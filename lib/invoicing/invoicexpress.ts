import 'server-only';
import { countryName } from '../countries';
import { InvoicingError, money, type InvoiceInput, type InvoicingProvider } from './types';

// InvoiceXpress API v2: https://{conta}.app.invoicexpress.com, autenticação por api_key no URL.
// Fatura-recibo: cria em rascunho → finaliza (fica com número e ATCUD) → PDF.

type IxDoc = { id: number; status?: string; sequence_number?: string; inverted_sequence_number?: string };

export function invoiceXpress(account: string, apiKey: string): InvoicingProvider {
  const slug = account.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\.app\.invoicexpress\.com.*$/, '');
  if (!/^[a-z0-9-]+$/.test(slug)) throw new InvoicingError('Nome da conta InvoiceXpress inválido (ex.: a-minha-empresa).');
  const base = `https://${slug}.app.invoicexpress.com`;

  async function call<T>(method: string, path: string, body?: unknown): Promise<{ status: number; data: T }> {
    const sep = path.includes('?') ? '&' : '?';
    const res = await fetch(`${base}${path}${sep}api_key=${encodeURIComponent(apiKey)}`, {
      method,
      headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
    const text = await res.text();
    let data: unknown = {};
    try { data = text ? JSON.parse(text) : {}; } catch { data = { errors: { error: text.slice(0, 200) } }; }
    if (res.status === 401 || res.status === 403) throw new InvoicingError('InvoiceXpress recusou a API key (confirme a conta e a chave).');
    if (!res.ok) throw new InvoicingError(`InvoiceXpress ${res.status}: ${errorText(data)}`);
    return { status: res.status, data: data as T };
  }

  const numberOf = (d: IxDoc) => `FR ${d.inverted_sequence_number ?? d.sequence_number ?? d.id}`;

  async function finalize(id: string): Promise<IxDoc> {
    const { data } = await call<{ invoice_receipt: IxDoc }>('PUT', `/invoice_receipts/${id}/change-state.json`, { invoice: { state: 'finalized' } });
    return data.invoice_receipt;
  }

  return {
    async issue(input, existingId, onCreated) {
      if (existingId) {
        const { data } = await call<{ invoice_receipt: IxDoc }>('GET', `/invoice_receipts/${existingId}.json`);
        const doc = data.invoice_receipt.status === 'draft' ? await finalize(existingId) : data.invoice_receipt;
        return { externalId: existingId, number: numberOf(doc) };
      }

      const { data: taxData } = await call<{ taxes: { name: string; value: string; region: string }[] }>('GET', '/taxes.json');
      const taxName = (rate: number) => {
        const zone = rate === 0 ? 'PT' : input.taxZone;
        const t = taxData.taxes.find((x) => Number(x.value) === rate && x.region === zone)
          ?? (rate === 0 ? taxData.taxes.find((x) => Number(x.value) === 0) : undefined);
        if (!t) throw new InvoicingError(`Falta a taxa de IVA de ${rate}% (${zone}) no InvoiceXpress. Crie-a em Definições → Impostos.`);
        return t.name;
      };

      const [y, m, d] = input.date.split('-');
      const date = `${d}/${m}/${y}`;
      const c = input.customer;
      const { data } = await call<{ invoice_receipt: IxDoc }>('POST', '/invoice_receipts.json', {
        invoice: {
          date, due_date: date,
          reference: input.reference,
          observations: `Encomenda ${input.reference} · pago por ${input.paymentLabel}`,
          proprietary_uid: input.orderId,
          ...(input.exemption ? { tax_exemption: input.exemption } : {}),
          client: {
            name: c.name, code: c.nif ?? input.email, email: input.email, fiscal_id: c.nif ?? '',
            address: c.address, postal_code: c.postalCode, city: c.city, country: countryName(c.country),
          },
          items: input.lines.map((l) => ({
            name: l.reference.slice(0, 60), description: l.name,
            unit_price: money(l.unitNet), quantity: l.quantity, discount: money(l.discountPct, 4),
            tax: { name: taxName(l.ratePct) },
          })),
        },
      });
      const id = String(data.invoice_receipt.id);
      await onCreated(id);
      return { externalId: id, number: numberOf(await finalize(id)) };
    },

    async issueCreditNote(input, existingId, onCreated) {
      const ncNumberOf = (d: IxDoc) => `NC ${d.inverted_sequence_number ?? d.sequence_number ?? d.id}`;
      const finalizeNc = async (id: string): Promise<IxDoc> => {
        const { data } = await call<{ credit_note: IxDoc }>('PUT', `/credit_notes/${id}/change-state.json`, {
          credit_note: { state: 'finalized', message: input.reason || 'Reembolso de encomenda' },
        });
        return data.credit_note;
      };
      if (existingId) {
        const { data } = await call<{ credit_note: IxDoc }>('GET', `/credit_notes/${existingId}.json`);
        const doc = data.credit_note.status === 'draft' ? await finalizeNc(existingId) : data.credit_note;
        return { externalId: existingId, number: ncNumberOf(doc) };
      }

      const { data: taxData } = await call<{ taxes: { name: string; value: string; region: string }[] }>('GET', '/taxes.json');
      const taxName = (rate: number) => {
        const zone = rate === 0 ? 'PT' : input.taxZone;
        const t = taxData.taxes.find((x) => Number(x.value) === rate && x.region === zone)
          ?? (rate === 0 ? taxData.taxes.find((x) => Number(x.value) === 0) : undefined);
        if (!t) throw new InvoicingError(`Falta a taxa de IVA de ${rate}% (${zone}) no InvoiceXpress.`);
        return t.name;
      };

      const [y, m, d] = input.date.split('-');
      const date = `${d}/${m}/${y}`;
      const c = input.customer;
      const { data } = await call<{ credit_note: IxDoc }>('POST', '/credit_notes.json', {
        credit_note: {
          date, due_date: date,
          reference: input.reference,
          observations: `${input.reason} · Encomenda ${input.reference}`,
          proprietary_uid: `nc-${input.refundId}`,
          owner_invoice_id: Number(input.originalExternalId),
          ...(input.exemption ? { tax_exemption: input.exemption } : {}),
          client: {
            name: c.name, code: c.nif ?? input.email, email: input.email, fiscal_id: c.nif ?? '',
            address: c.address, postal_code: c.postalCode, city: c.city, country: countryName(c.country),
          },
          items: input.lines.map((l) => ({
            name: l.reference.slice(0, 60), description: l.name,
            unit_price: money(l.unitNet), quantity: l.quantity, discount: money(l.discountPct, 4),
            tax: { name: taxName(l.ratePct) },
          })),
        },
      });
      const id = String(data.credit_note.id);
      await onCreated(id);
      return { externalId: id, number: ncNumberOf(await finalizeNc(id)) };
    },

    async pdfUrl(externalId) {
      // O PDF é gerado de forma assíncrona: 202 = ainda não está pronto.
      for (let i = 0; i < 6; i++) {
        const { status, data } = await call<{ output?: { pdfUrl?: string } }>('GET', `/api/pdf/${externalId}.json?second_copy=false`);
        if (status === 200 && data.output?.pdfUrl) return data.output.pdfUrl;
        await new Promise((r) => setTimeout(r, 1000));
      }
      throw new InvoicingError('O PDF da fatura ainda está a ser gerado. Tente daqui a um minuto.');
    },

    async test() {
      const { data } = await call<{ taxes: unknown[] }>('GET', '/taxes.json');
      return `Conta ${slug} ligada (${data.taxes?.length ?? 0} taxas de IVA).`;
    },
  };
}

function errorText(data: unknown): string {
  const e = (data as { errors?: unknown })?.errors;
  if (Array.isArray(e)) return e.map((x) => (x as { error?: string }).error ?? JSON.stringify(x)).join('; ').slice(0, 300);
  if (e && typeof e === 'object') return String((e as { error?: string }).error ?? JSON.stringify(e)).slice(0, 300);
  return JSON.stringify(data).slice(0, 300);
}
