import Link from 'next/link';
import { Badge, Card, EmptyState, PageHeader, SearchBox } from '@/components/painel/ui';
import { formatPrice } from '@/lib/format';
import { can, formatDate, getStoreContext, ORDER_STATUS, orderNumber, PRODUCT_STATUS } from '@/lib/painel';

export default async function SearchPage({ params, searchParams }: {
  params: Promise<{ storeId: string }>; searchParams: Promise<{ q?: string }>;
}) {
  const { storeId } = await params;
  const { q = '' } = await searchParams;
  const { db, role } = await getStoreContext(storeId);
  const base = `/painel/${storeId}`;
  const term = q.trim().replace(/^#/, '').replace(/[%_,()]/g, '');

  const orders = can(role, 'orders');
  const catalog = can(role, 'catalog');
  const [o, p, c] = term ? await Promise.all([
    orders
      ? (/^\d+$/.test(term)
          ? db.from('orders').select('id, number, status, total_cents, placed_at, email').eq('store_id', storeId).is('deleted_at', null).eq('number', Number(term))
          : db.from('orders').select('id, number, status, total_cents, placed_at, email').eq('store_id', storeId).is('deleted_at', null).ilike('email', `%${term}%`).order('placed_at', { ascending: false }).limit(10))
      : null,
    catalog
      ? db.from('products').select('id, name, status').eq('store_id', storeId).is('deleted_at', null).ilike('name', `%${term}%`).limit(10)
      : null,
    orders
      ? db.from('customers').select('id, first_name, last_name, email').eq('store_id', storeId).is('deleted_at', null)
          .or(`email.ilike.%${term}%,first_name.ilike.%${term}%,last_name.ilike.%${term}%`).limit(10)
      : null,
  ]) : [null, null, null];
  const total = (o?.data?.length ?? 0) + (p?.data?.length ?? 0) + (c?.data?.length ?? 0);

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Pesquisa" />
      <div className="mb-6 flex"><SearchBox action={`${base}/pesquisa`} defaultValue={q} placeholder="N.º de encomenda, produto, nome ou e-mail do cliente…" /></div>
      {!term ? null : total === 0 ? <EmptyState title={`Sem resultados para “${q}”`} /> : (
        <div className="space-y-6">
          {!!o?.data?.length && (
            <Card title="Encomendas">
              <ul className="divide-y divide-elevated">
                {o.data.map((x) => (
                  <li key={x.id} className="relative flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-3 text-sm sm:flex-nowrap sm:py-2.5">
                    <Link href={`${base}/encomendas/${x.id}`} className="font-semibold after:absolute after:inset-0 hover:underline">{orderNumber(x.number)}</Link>
                    <span className="truncate text-muted max-sm:order-1 max-sm:basis-full sm:flex-1">{x.email} · {formatDate(x.placed_at)}</span>
                    <span className="tnum">{formatPrice(x.total_cents)}</span>
                    <Badge tone={ORDER_STATUS[x.status].tone}>{ORDER_STATUS[x.status].label}</Badge>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {!!p?.data?.length && (
            <Card title="Produtos">
              <ul className="divide-y divide-elevated">
                {p.data.map((x) => (
                  <li key={x.id} className="relative flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-3 text-sm sm:py-2.5">
                    <Link href={`${base}/produtos/${x.id}`} className="min-w-0 flex-1 font-semibold after:absolute after:inset-0 hover:underline">{x.name}</Link>
                    <Badge tone={PRODUCT_STATUS[x.status].tone}>{PRODUCT_STATUS[x.status].label}</Badge>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {!!c?.data?.length && (
            <Card title="Clientes">
              <ul className="divide-y divide-elevated">
                {c.data.map((x) => (
                  <li key={x.id} className="relative flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-3 text-sm sm:py-2.5">
                    <Link href={`${base}/clientes/${x.id}`} className="font-semibold after:absolute after:inset-0 hover:underline">
                      {[x.first_name, x.last_name].filter(Boolean).join(' ') || x.email}
                    </Link>
                    <span className="min-w-0 truncate text-muted">{x.email}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
