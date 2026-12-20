import Link from 'next/link';
import { Badge, Card, EmptyState, PageHeader, Tabs, table } from '@/components/painel/ui';
import { RETURN_REASONS } from '@/lib/notify';
import { formatDateTime, orderNumber, requirePermission } from '@/lib/painel';
import { RETURN_STATUS } from '../encomendas/returns-card';

const FILTERS: Record<string, { label: string; statuses?: string[] }> = {
  'por-tratar': { label: 'Por tratar', statuses: ['requested', 'received'] },
  aprovadas: { label: 'À espera dos artigos', statuses: ['approved'] },
  todas: { label: 'Todas' },
};

type Row = {
  id: string; status: string; reason: string; created_at: string;
  orders: { id: string; number: number; email: string } | null;
  return_items: { quantity: number }[];
};

export default async function ReturnsPage({ params, searchParams }: {
  params: Promise<{ storeId: string }>; searchParams: Promise<{ estado?: string }>;
}) {
  const { storeId } = await params;
  const { estado = 'por-tratar' } = await searchParams;
  const { db } = await requirePermission(storeId, 'orders');
  const base = `/painel/${storeId}`;
  const filter = FILTERS[estado] ?? FILTERS['por-tratar'];

  let query = db.from('return_requests')
    .select('id, status, reason, created_at, orders (id, number, email), return_items (quantity)')
    .eq('store_id', storeId).is('deleted_at', null).order('created_at', { ascending: false }).limit(200);
  if (filter.statuses) query = query.in('status', filter.statuses);
  const { data } = await query;
  const rows = (data ?? []) as unknown as Row[];

  return (
    <>
      <PageHeader title="Devoluções" subtitle="Pedidos feitos pelos clientes na página da encomenda. Decida, receba os artigos e reembolse a partir da encomenda." />
      <Tabs items={Object.entries(FILTERS).map(([key, f]) => ({ href: `${base}/devolucoes?estado=${key}`, active: estado === key, label: f.label }))} />
      <Card padded={false}>
        {rows.length === 0 ? <div className="p-5"><EmptyState title="Sem devoluções neste filtro" /></div> : (
          <div className={table.wrap}>
            <table className={table.table}>
              <thead><tr>
                <th className={table.th}>Encomenda</th><th className={table.th}>Pedido</th><th className={table.th}>Cliente</th>
                <th className={table.th}>Artigos</th><th className={table.th}>Motivo</th><th className={table.th}>Estado</th>
              </tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className={table.row}>
                    <td data-cell="main" className={table.td}>
                      {r.orders && <Link href={`${base}/encomendas/${r.orders.id}`} className="font-semibold hover:underline">{orderNumber(r.orders.number)}</Link>}
                    </td>
                    <td data-label="Pedido" className={`${table.td} text-muted`}>{formatDateTime(r.created_at)}</td>
                    <td data-label="Cliente" className={table.td}>{r.orders?.email}</td>
                    <td data-label="Artigos" className={`${table.td} tnum`}>{r.return_items.reduce((s, i) => s + i.quantity, 0)}</td>
                    <td data-label="Motivo" className={table.td}>{RETURN_REASONS[r.reason] ?? r.reason}</td>
                    <td data-cell="side" className={table.td}><Badge tone={RETURN_STATUS[r.status]?.tone}>{RETURN_STATUS[r.status]?.label ?? r.status}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
