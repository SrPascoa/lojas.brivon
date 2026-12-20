import { Download } from 'lucide-react';
import Link from 'next/link';
import { Badge, Card, EmptyState, LinkButton, PageHeader, SearchBox, Tabs, table } from '@/components/painel/ui';
import { formatPrice } from '@/lib/format';
import { formatDateTime, ORDER_STATUS, orderNumber, PAYMENT_METHOD, requirePermission } from '@/lib/painel';

const FILTERS: Record<string, { label: string; statuses?: string[] }> = {
  todas: { label: 'Todas' },
  'por-tratar': { label: 'Por preparar', statuses: ['paid', 'processing'] },
  pending: { label: 'Pagamento pendente', statuses: ['pending'] },
  shipped: { label: 'Enviadas', statuses: ['shipped'] },
  delivered: { label: 'Entregues', statuses: ['delivered'] },
  cancelled: { label: 'Canceladas', statuses: ['cancelled', 'refunded'] },
};
const PAGE = 50;

type Row = {
  id: string; number: number; status: string; total_cents: number; placed_at: string; email: string;
  customers: { first_name: string | null; last_name: string | null } | null;
  payments: { method: string }[]; order_items: { quantity: number }[];
};

export default async function OrdersPage({ params, searchParams }: {
  params: Promise<{ storeId: string }>; searchParams: Promise<{ estado?: string; q?: string; pagina?: string }>;
}) {
  const { storeId } = await params;
  const { estado = 'todas', q = '', pagina } = await searchParams;
  const page = Math.max(1, Number(pagina) || 1);
  const { db } = await requirePermission(storeId, 'orders');
  const base = `/painel/${storeId}/encomendas`;
  const filter = FILTERS[estado] ?? FILTERS.todas;

  let query = db.from('orders')
    .select('id, number, status, total_cents, placed_at, email, customers (first_name, last_name), payments (method), order_items (quantity)', { count: 'exact' })
    .eq('store_id', storeId).is('deleted_at', null)
    .order('placed_at', { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1);
  if (filter.statuses) query = query.in('status', filter.statuses);
  const term = q.trim().replace(/^#/, '');
  if (/^\d+$/.test(term)) query = query.eq('number', Number(term));
  else if (term) query = query.ilike('email', `%${term.replace(/[%_]/g, '')}%`);

  const [{ data, count }, ...counts] = await Promise.all([
    query,
    ...['por-tratar', 'pending'].map((k) =>
      db.from('orders').select('id', { count: 'exact', head: true }).eq('store_id', storeId).is('deleted_at', null).in('status', FILTERS[k].statuses!)),
  ]);
  const badge = { 'por-tratar': counts[0].count ?? 0, pending: counts[1].count ?? 0 } as Record<string, number>;
  const rows = (data ?? []) as unknown as Row[];
  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE));
  const link = (p: Record<string, string | number>) =>
    `${base}?${new URLSearchParams({ estado, ...(q ? { q } : {}), ...Object.fromEntries(Object.entries(p).map(([k, v]) => [k, String(v)])) })}`;

  return (
    <>
      <PageHeader
        title="Encomendas"
        subtitle={`${count ?? 0} ${count === 1 ? 'encomenda' : 'encomendas'}`}
        actions={
          <LinkButton href={`${base}/exportar${estado !== 'todas' ? `?estado=${encodeURIComponent(estado)}` : ''}`} variant="secondary">
            <Download className="size-4" /> Exportar CSV
          </LinkButton>
        }
      />
      <div className="flex flex-wrap items-start gap-3">
        <Tabs items={Object.entries(FILTERS).map(([key, f]) => ({
          href: `${base}?estado=${key}`, active: estado === key,
          label: badge[key] ? <>{f.label} <span className="ml-1 rounded-full bg-brivon-orange px-1.5 text-[11px] text-white">{badge[key]}</span></> : f.label,
        }))} />
        <SearchBox action={base} defaultValue={q} placeholder="N.º da encomenda ou e-mail…" hidden={{ estado }} />
      </div>

      <Card padded={false}>
        {rows.length === 0 ? <div className="p-5"><EmptyState title="Nenhuma encomenda encontrada" /></div> : (
          <div className={table.wrap}>
            <table className={table.table}>
              <thead><tr>
                <th className={table.th}>Encomenda</th><th className={table.th}>Data</th><th className={table.th}>Cliente</th>
                <th className={table.th}>Artigos</th><th className={table.th}>Pagamento</th>
                <th className={`${table.th} text-right`}>Total</th><th className={table.th}>Estado</th>
              </tr></thead>
              <tbody>
                {rows.map((o) => {
                  const name = [o.customers?.first_name, o.customers?.last_name].filter(Boolean).join(' ');
                  return (
                    <tr key={o.id} className={table.row}>
                      <td data-cell="main" className={table.td}><Link href={`${base}/${o.id}`} className="font-semibold hover:underline">{orderNumber(o.number)}</Link></td>
                      <td data-label="Data" className={`${table.td} text-muted`}>{formatDateTime(o.placed_at)}</td>
                      <td data-label="Cliente" className={table.td}><span><span className="block">{name || o.email}</span>{name && <span className="text-xs text-muted">{o.email}</span>}</span></td>
                      <td data-cell="extra" className={`${table.td} tnum`}>{o.order_items.reduce((s, i) => s + i.quantity, 0)}</td>
                      <td data-label="Pagamento" className={table.td}>{PAYMENT_METHOD[o.payments[0]?.method] ?? '—'}</td>
                      <td data-label="Total" className={`${table.td} tnum text-right font-semibold`}>{formatPrice(o.total_cents)}</td>
                      <td data-cell="side" className={table.td}><Badge tone={ORDER_STATUS[o.status].tone}>{ORDER_STATUS[o.status].label}</Badge></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {pages > 1 && (
        <nav className="mt-4 flex items-center justify-between text-sm" aria-label="Páginas">
          {page > 1 ? <Link href={link({ pagina: page - 1 })} className="py-2.5 font-semibold hover:underline">← Anteriores</Link> : <span />}
          <span className="text-muted">Página {page} de {pages}</span>
          {page < pages ? <Link href={link({ pagina: page + 1 })} className="py-2.5 font-semibold hover:underline">Seguintes →</Link> : <span />}
        </nav>
      )}
    </>
  );
}
