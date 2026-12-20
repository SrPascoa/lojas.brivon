// Utilitários CSV (RFC 4180) preparados para Excel em Portugal:
// separador ";" na exportação + BOM UTF-8 (\uFEFF), e deteção automática de ";" ou "," na importação.

function escapeCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  let s = String(value);
  // Previne injeção de fórmulas em folhas de cálculo (=, +, -, @), mantendo números negativos.
  if (/^[=+\-@\t\r]/.test(s) && !/^-\d+([.,]\d+)?$/.test(s)) s = `'${s}`;
  if (/[;"\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function toCsv(headers: string[], rows: (string | number | null | undefined)[][]): string {
  const lines = [headers.map(escapeCell).join(';'), ...rows.map((r) => r.map(escapeCell).join(';'))];
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

export const centsToDecimal = (cents: number | null | undefined) =>
  ((cents ?? 0) / 100).toFixed(2).replace('.', ',');

export function csvResponse(filename: string, csv: string): Response {
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    },
  });
}

function normalizeHeader(h: string): string {
  return h.trim().toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
}

export function parseCsv(raw: string): { headers: string[]; rows: { line: number; data: Record<string, string> }[] } {
  const text = raw.replace(/^\uFEFF/, '');
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const semi = (firstLine.match(/;/g) ?? []).length;
  const comma = (firstLine.match(/,/g) ?? []).length;
  const sep = semi >= comma ? ';' : ',';

  const matrix: { line: number; cells: string[] }[] = [];
  let cells: string[] = [];
  let cell = '';
  let inQuotes = false;
  let line = 1;
  let rowLine = 1;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; }
        else inQuotes = false;
      } else {
        if (ch === '\n') line++;
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === sep) {
      cells.push(cell.trim());
      cell = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      cells.push(cell.trim());
      cell = '';
      if (cells.some((c) => c !== '')) matrix.push({ line: rowLine, cells });
      cells = [];
      line++;
      rowLine = line;
    } else {
      cell += ch;
    }
  }
  cells.push(cell.trim());
  if (cells.some((c) => c !== '')) matrix.push({ line: rowLine, cells });

  if (!matrix.length) return { headers: [], rows: [] };
  const headers = matrix[0].cells.map(normalizeHeader);
  const rows = matrix.slice(1).map((r) => ({
    line: r.line,
    data: Object.fromEntries(headers.map((h, idx) => [h, r.cells[idx] ?? ''])),
  }));
  return { headers, rows };
}
