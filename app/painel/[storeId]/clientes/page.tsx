import { Download } from 'lucide-react';
import Link from 'next/link';
import { Card, EmptyState, LinkButton, PageHeader, SearchBox, Tabs, table } from '@/components/painel/ui';
import { formatPrice } from '@/lib/format';
import { formatDate, requirePermission } from '@/lib/painel';

type Customer = { id: string; first_name: string | null; last_name: string | null; email: string; phone: string | null; created_at: string };
type Stats = { customer_id: string; orders: number; spent_cents: number; last_order_at: string | null };

export default async function CustomersPage({ params, searchParams }: {
  params: Promise<{ storeId: string }>; searchParams: Promise<{ q?: string; ordem?: string }>;
}) {
  const { storeId } = await params;
  const { q = '', ordem = 'recentes' } = await searchParams;
  const { db } = await requirePermission(storeId, 'orders');
  const base = `/painel/${storeId}/clientes`;
  const term = q.trim().replace(/[%_,()]/g, '');
  const cols = 'id, first_name, last_name, email, phone, created_at';

  let customers: Customer[] = [];
  let stats: Stats[] = [];
  if (ordem === 'gasto' && !term) {
    // Melhores clientes: ordena pelas estatísticas e depois carrega os dados.
    const { data } = await db.from('customer_stats').select('*').eq('store_id', storeId).order('spent_cents', { ascending: false }).limit(100);
    stats = (data ?? []) as Stats[];
    const { data: c } = await db.from('customers').select(cols).in('id', stats.map((s) => s.customer_id));
    const byId = new Map((c ?? []).map((x) => [x.id, x as Customer]));
    customers = stats.map((s) => byId.get(s.customer_id)).filter(Boolean) as Customer[];
  } else {
    let query = db.from('customers').select(cols).eq('store_id', storeId).is('deleted_at', null).order('created_at', { ascending: false }).limit(100);
    if (term) query = query.or(`email.ilike.%${term}%,first_name.ilike.%${term}%,last_name.ilike.%${term}%,phone.ilike.%${term}%`);
    customers = ((await query).data ?? []) as Customer[];
    const { data } = await db.from('customer_stats').select('*').in('customer_id', customers.map((c) => c.id));
    stats = (data ?? []) as Stats[];
  }
  const statOf = new Map(stats.map((s) => [s.customer_id, s]));
  const { count } = await db.from('customers').select('id', { count: 'exact', head: true }).eq('store_id', storeId).is('deleted_at', null);

  return (
    <>
      <PageHeader
        title="Clientes"
        subtitle={`${count ?? 0} clientes na loja`}
        actions={<LinkButton href={`${base}/exportar`} variant="secondary"><Download className="size-4" /> Exportar CSV</LinkButton>}
      />
      <div className="flex flex-wrap items-start gap-3">
        <Tabs items={[
          { href: `${base}?ordem=recentes`, label: 'Mais recentes', active: ordem !== 'gasto' },
          { href: `${base}?ordem=gasto`, label: 'Melhores clientes', active: ordem === 'gasto' },
        ]} />
        <SearchBox action={base} defaultValue={q} placeholder="Nome, e-mail ou telemóvel…" />
      </div>
      <Card padded={false}>
        {customers.length === 0 ? <div className="p-5"><EmptyState title="Nenhum cliente encontrado" /></div> : (
          <div className={table.wrap}>
            <table className={table.table}>
              <thead><tr>
                <th className={table.th}>Cliente</th><th className={table.th}>Telemóvel</th><th className={`${table.th} text-right`}>Encomendas</th>
                <th className={`${table.th} text-right`}>Total gasto</th><th className={table.th}>Última compra</th><th className={table.th}>Cliente desde</th>
              </tr></thead>
              <tbody>
                {customers.map((c) => {
                  const s = statOf.get(c.id);
                  const name = [c.first_name, c.last_name].filter(Boolean).join(' ');
                  return (
                    <tr key={c.id} className={table.row}>
                      <td data-cell="main" className={table.td}>
                        <Link href={`${base}/${c.id}`} className="flex items-center gap-3">
                          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brivon-orange/15 to-brivon-blue/15 text-sm font-bold">
                            {(name || c.email)[0].toUpperCase()}
                          </span>
                          <span className="min-w-0">
                            <span className="block font-semibold hover:underline">{name || c.email}</span>
                            {name && <span className="block text-xs text-muted">{c.email}</span>}
                          </span>
                        </Link>
                      </td>
                      <td data-label="Telemóvel" className={`${table.td} tnum text-muted`}>{c.phone ?? '—'}</td>
                      <td data-label="Encomendas" className={`${table.td} tnum text-right`}>{s?.orders ?? 0}</td>
                      <td data-cell="side" className={`${table.td} tnum text-right font-semibold`}>{formatPrice(s?.spent_cents ?? 0)}</td>
                      <td data-label="Última compra" className={`${table.td} text-muted`}>{formatDate(s?.last_order_at)}</td>
                      <td data-cell="extra" className={`${table.td} text-muted`}>{formatDate(c.created_at)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
