import { ChevronRight, Package, Truck } from 'lucide-react';
import Link from 'next/link';
import { requireCustomer } from '@/lib/customer-auth';
import { formatPrice } from '@/lib/format';
import { cn } from '@/lib/utils';
import { IN_PROGRESS, PageTitle, StatusBadge, Thumbs, date, orderNumber, type MyOrder } from '../../ui';

const FILTERS = {
  todas: { label: 'Todas', match: () => true },
  curso: { label: 'Em curso', match: (s: string) => IN_PROGRESS.includes(s) },
  concluidas: { label: 'Entregues', match: (s: string) => s === 'delivered' },
  canceladas: { label: 'Canceladas', match: (s: string) => s === 'cancelled' || s === 'refunded' },
} as const;

export default async function OrdersPage({ params, searchParams }: {
  params: Promise<{ store: string }>; searchParams: Promise<{ estado?: string }>;
}) {
  const me = await requireCustomer((await params).store, '/conta/encomendas');
  const { estado = 'todas' } = await searchParams;
  const filter = estado in FILTERS ? (estado as keyof typeof FILTERS) : 'todas';
  const { data } = await me.db.rpc('my_orders', { p_store_id: me.store.id });
  const all = (data ?? []) as MyOrder[];
  const orders = all.filter((o) => FILTERS[filter].match(o.status));
  const root = `${me.base}/conta/encomendas`;

  return (
    <>
      <PageTitle title="Encomendas" text={`${all.length} ${all.length === 1 ? 'encomenda' : 'encomendas'} em ${me.store.name}`} />
      <nav aria-label="Filtrar encomendas" className="scroll-row -mx-4 mb-4 px-4 sm:mx-0 sm:px-0">
        <ul className="flex gap-2">
          {Object.entries(FILTERS).map(([key, f]) => {
            const n = all.filter((o) => f.match(o.status)).length;
            return (
              <li key={key}>
                <Link href={key === 'todas' ? root : `${root}?estado=${key}`} aria-current={filter === key ? 'page' : undefined}
                  className={cn('flex items-center gap-2 whitespace-nowrap rounded-full border px-4 py-2.5 text-sm font-medium transition md:py-2',
                    filter === key ? 'border-ink bg-ink text-white' : 'border-line bg-surface hover:border-line-strong')}>
                  {f.label} <span className={filter === key ? 'text-white/70' : 'text-muted'}>{n}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {orders.length === 0 ? (
        <div className="rounded-card border border-line bg-surface p-6 text-center sm:p-10">
          <Package className="mx-auto size-10 text-muted" aria-hidden />
          <p className="mt-3 font-semibold">{all.length ? 'Nenhuma encomenda neste filtro' : 'Ainda não tem encomendas'}</p>
          {!all.length && <Link href={me.base || '/'} className="mt-5 inline-block rounded-lg bg-ink px-5 py-3 text-sm font-semibold text-white">Começar a comprar</Link>}
        </div>
      ) : (
        <ul className="space-y-3">
          {orders.map((o) => (
            <li key={o.id}>
              <Link href={`${root}/${o.id}`} className="flex items-center gap-3 rounded-card border border-line bg-surface p-3.5 transition sm:gap-4 hover:border-line-strong hover:shadow-lift sm:p-5">
                {/* Em telemóvel, só a primeira fotografia. */}
                <div className="shrink-0 max-sm:[&_span]:!m-0 max-sm:[&_span:nth-child(n+2)]:hidden"><Thumbs images={o.images} /></div>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2"><span className="font-semibold">{orderNumber(o.number)}</span><StatusBadge status={o.status} /></p>
                  <p className="mt-1 truncate text-sm text-muted">
                    {date.format(new Date(o.placed_at))} · {o.item_count} {o.item_count === 1 ? 'artigo' : 'artigos'}{o.item_names ? ` · ${o.item_names}` : ''}
                  </p>
                  {o.shipment?.tracking_number && (
                    <p className="mt-1 flex items-center gap-1.5 text-sm text-cobalt"><Truck className="size-4" aria-hidden />{o.shipment.carrier.toUpperCase()} {o.shipment.tracking_number}</p>
                  )}
                  <p className="tnum mt-1 text-sm font-semibold sm:hidden">{formatPrice(o.total_cents)}</p>
                  {o.status === 'pending' && <p className="mt-1 text-sm font-semibold text-amber">Por pagar</p>}
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <span className="tnum font-semibold max-sm:hidden">{formatPrice(o.total_cents)}</span>
                  <ChevronRight className="size-5 text-muted" aria-hidden />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
