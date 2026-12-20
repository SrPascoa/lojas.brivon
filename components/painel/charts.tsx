'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';

// Gráficos do dashboard em SVG puro. Série única na cor da marca (#0078d8, validada:
// contraste ≥ 3:1 na superfície). Texto sempre com tokens de texto, nunca com a cor da série.

const eur = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const eurFull = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' });
const dayFmt = new Intl.DateTimeFormat('pt-PT', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const dayLong = new Intl.DateTimeFormat('pt-PT', { weekday: 'short', day: 'numeric', month: 'long', timeZone: 'UTC' });

type Point = { day: string; revenue: number; orders: number };

function niceMax(v: number): number {
  if (v <= 0) return 100;
  const mag = 10 ** Math.floor(Math.log10(v));
  const n = v / mag;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * mag;
}

export function SalesChart({ data }: { data: Point[] }) {
  const gradId = useId();
  const ref = useRef<SVGSVGElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  // Desenha à largura real do cartão: o texto dos eixos mantém o tamanho legível.
  const [W, setW] = useState(640);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = 240, L = 52, R = 12, T = 16, B = 28;
  const max = niceMax(Math.max(...data.map((d) => d.revenue / 100), 0));
  const x = (i: number) => L + (data.length <= 1 ? 0 : (i * (W - L - R)) / (data.length - 1));
  const y = (cents: number) => T + (H - T - B) * (1 - cents / 100 / max);

  const { line, area } = useMemo(() => {
    const pts = data.map((d, i) => `${x(i).toFixed(1)},${y(d.revenue).toFixed(1)}`);
    return { line: `M${pts.join('L')}`, area: `M${x(0)},${H - B}L${pts.join('L')}L${x(data.length - 1)},${H - B}Z` };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, max, W]);

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => max * f);
  const labelEvery = Math.max(1, Math.ceil(data.length / Math.max(3, Math.floor(W / 90))));

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    const rect = ref.current!.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    const i = Math.round(((px - L) / (W - L - R)) * (data.length - 1));
    setHover(Math.min(data.length - 1, Math.max(0, i)));
  }

  const h = hover != null ? data[hover] : null;

  return (
    <div ref={box} className="relative">
      <svg
        ref={ref}
        viewBox={`0 0 ${W} ${H}`}
        width={W}
        height={H}
        className="block max-w-full touch-pan-y select-none"
        role="img"
        aria-label={`Vendas diárias: ${data.length} dias, total ${eurFull.format(data.reduce((s, d) => s + d.revenue, 0) / 100)}`}
        onPointerDown={onMove}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0078d8" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#0078d8" stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t * 100)} y2={y(t * 100)} stroke="#e2e8f0" strokeDasharray={t ? '3 4' : undefined} />
            <text x={L - 8} y={y(t * 100)} dy="0.32em" textAnchor="end" className="fill-slate-500 text-[11px]">
              {t >= 1000 ? `${(t / 1000).toLocaleString('pt-PT', { maximumFractionDigits: 1 })}k €` : `${t} €`}
            </text>
          </g>
        ))}
        {data.map((d, i) => (i % labelEvery === 0 || i === data.length - 1) && (
          <text key={d.day} x={x(i)} y={H - 8} textAnchor="middle" className="fill-slate-500 text-[11px]">
            {dayFmt.format(new Date(d.day))}
          </text>
        ))}
        <path d={area} fill={`url(#${gradId})`} />
        <path d={line} fill="none" stroke="#0078d8" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {h && hover != null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} stroke="#94a3b8" strokeDasharray="3 3" />
            <circle cx={x(hover)} cy={y(h.revenue)} r={5} fill="#0078d8" stroke="#fff" strokeWidth={2} />
          </g>
        )}
      </svg>
      {h && hover != null && (
        <div
          className="pointer-events-none absolute top-1 z-10 -translate-x-1/2 rounded-lg bg-ink px-3 py-2 text-xs text-white shadow-lg"
          style={{ left: `clamp(5.5rem, ${(x(hover) / W) * 100}%, calc(100% - 5.5rem))` }}
        >
          <p className="font-semibold capitalize">{dayLong.format(new Date(h.day))}</p>
          <p className="tnum">{eurFull.format(h.revenue / 100)} · {h.orders} {h.orders === 1 ? 'encomenda' : 'encomendas'}</p>
        </div>
      )}
    </div>
  );
}

// Mini-tendência nos cartões de indicadores (decorativa: o valor está escrito ao lado).
export function Sparkline({ values, color = '#0078d8' }: { values: number[]; color?: string }) {
  if (values.length < 2) return null;
  const W = 96, H = 32, max = Math.max(...values, 1);
  const pts = values.map((v, i) => `${((i * W) / (values.length - 1)).toFixed(1)},${(H - 2 - (v / max) * (H - 4)).toFixed(1)}`);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-8 w-14 sm:w-24" aria-hidden>
      <polyline points={pts.join(' ')} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

// Barras horizontais (comparar magnitudes entre categorias / meses). Rótulos e valores em texto.
export function HBars({ rows, format = 'eur' }: { rows: { label: string; value: number }[]; format?: 'eur' | 'number' }) {
  const max = Math.max(...rows.map((r) => r.value), 1);
  const total = rows.reduce((s, r) => s + r.value, 0) || 1;
  const [active, setActive] = useState<number | null>(null);
  return (
    <ul className="space-y-3">
      {rows.map((r, i) => (
        <li key={r.label} onPointerEnter={() => setActive(i)} onPointerLeave={() => setActive(null)}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate font-medium">{r.label}</span>
            <span className="tnum shrink-0 text-muted">
              {format === 'eur' ? eur.format(r.value / 100) : r.value.toLocaleString('pt-PT')}
              <span className="ml-1.5 text-xs">({Math.round((r.value / total) * 100)}%)</span>
            </span>
          </div>
          <div className="h-2.5 rounded-full bg-elevated">
            <div
              className="h-full rounded-full bg-brivon-blue transition-opacity"
              style={{ width: `${Math.max(2, (r.value / max) * 100)}%`, opacity: active == null || active === i ? 1 : 0.45 }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
