import { AlertCircle, ArrowRight, Heart, Mail, MapPin, MessageCircle, Package, Phone, Truck } from 'lucide-react';
import Link from 'next/link';
import { displayName, myWishlist, requireCustomer } from '@/lib/customer-auth';
import { formatPrice } from '@/lib/format';
import { whatsappLink } from '@/lib/verticals';
import { AccountMenu } from '../nav';
import { IN_PROGRESS, OrderProgress, Panel, StatusBadge, Thumbs, date, orderNumber, type MyOrder } from '../ui';

const since = new Intl.DateTimeFormat('pt-PT', { month: 'long', year: 'numeric', timeZone: 'Europe/Lisbon' });

export default async function AccountOverview({ params }: { params: Promise<{ store: string }> }) {
  const me = await requireCustomer((await params).store);
  const { store, base } = me;
  const [{ data }, wishlist, { count: addressCount }] = await Promise.all([
    me.db.rpc('my_orders', { p_store_id: store.id }),
    myWishlist(store.id),
    me.customer
      ? me.db.from('addresses').select('id', { count: 'exact', head: true }).eq('customer_id', me.customer.id).is('deleted_at', null)
      : Promise.resolve({ count: 0 }),
  ]);
  const orders = (data ?? []) as MyOrder[];
  const active = orders.filter((o) => IN_PROGRESS.includes(o.status));
  const toPay = orders.filter((o) => o.status === 'pending');
  const latest = active[0] ?? orders[0];
  const whatsapp = whatsappLink(store.settings.whatsapp);

  const stats = [
    { label: 'Encomendas', value: orders.length, href: '/encomendas', icon: Package },
    { label: 'Em curso', value: active.length, href: '/encomendas?estado=curso', icon: Truck },
    { label: 'Lista de desejos', value: wishlist.length, href: '/desejos', icon: Heart },
    { label: 'Moradas', value: addressCount ?? 0, href: '/moradas', icon: MapPin },
  ];

  return (
    <>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold sm:text-3xl">Olá, {displayName(me)}</h1>
        <p className="mt-1 text-sm text-muted">Cliente desde {since.format(new Date(me.user.created_at))}</p>
      </div>

      {toPay.length > 0 && (
        <Link href={`${base}/conta/encomendas/${toPay[0].id}`}
          className="mb-6 flex items-center gap-3 rounded-card border border-amber/30 bg-amber-soft p-4 text-sm text-amber transition hover:brightness-95">
          <AlertCircle className="size-5 shrink-0" aria-hidden />
          <span className="flex-1"><strong>{toPay.length === 1 ? 'Tem 1 encomenda por pagar.' : `Tem ${toPay.length} encomendas por pagar.`}</strong> Conclua o pagamento para a reservarmos.</span>
          <ArrowRight className="size-4 shrink-0" aria-hidden />
        </Link>
      )}

      <AccountMenu base={base} info={{
        '/encomendas': active.length ? `${active.length} em curso` : orders.length, '/desejos': wishlist.length, '/moradas': addressCount ?? 0,
      }} />

      <ul className="mb-6 grid grid-cols-4 gap-3 max-md:hidden">
        {stats.map(({ label, value, href, icon: Icon }) => (
          <li key={label}>
            <Link href={`${base}/conta${href}`} className="flex h-full flex-col gap-3 rounded-card border border-line bg-surface p-4 transition hover:border-line-strong hover:shadow-lift">
              <Icon className="size-5 text-emerald" aria-hidden />
              <span><span className="tnum block text-2xl font-bold">{value}</span><span className="text-sm text-muted">{label}</span></span>
            </Link>
          </li>
        ))}
      </ul>

      <div className="grid gap-6 xl:grid-cols-[1fr_300px]">
        <Panel title={latest && IN_PROGRESS.includes(latest.status) ? 'Encomenda em curso' : 'Última encomenda'}
          action={orders.length > 1 && <Link href={`${base}/conta/encomendas`} className="-my-2.5 py-2.5 text-sm font-semibold text-cobalt hover:underline">Ver todas</Link>}>
          {latest ? (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center gap-4">
                <Thumbs images={latest.images} />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2"><span className="font-semibold">{orderNumber(latest.number)}</span><StatusBadge status={latest.status} /></p>
                  <p className="mt-1 truncate text-sm text-muted">{date.format(new Date(latest.placed_at))} · {latest.item_names}</p>
                </div>
                <span className="tnum font-semibold">{formatPrice(latest.total_cents)}</span>
              </div>
              <OrderProgress status={latest.status} compact />
              {latest.shipment?.tracking_number && (
                <p className="flex items-center gap-2 text-sm"><Truck className="size-4 text-cobalt" aria-hidden />
                  Seguimento {latest.shipment.carrier.toUpperCase()}:{' '}
                  {latest.shipment.tracking_url
                    ? <a href={latest.shipment.tracking_url} target="_blank" rel="noopener" className="font-semibold text-cobalt underline">{latest.shipment.tracking_number}</a>
                    : <strong>{latest.shipment.tracking_number}</strong>}
                </p>
              )}
              <Link href={`${base}/conta/encomendas/${latest.id}`} className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-ink px-4 max-sm:w-full sm:h-10 text-sm font-semibold text-white hover:brightness-125">
                Ver detalhes <ArrowRight className="size-4" aria-hidden />
              </Link>
            </div>
          ) : (
            <div className="py-6 text-center">
              <Package className="mx-auto size-10 text-muted" aria-hidden />
              <p className="mt-3 font-semibold">Ainda não tem encomendas</p>
              <p className="mt-1 text-sm text-muted">As compras feitas com {me.user.email} aparecem aqui, incluindo as que fez como convidado.</p>
              <Link href={base || '/'} className="mt-5 inline-block rounded-lg bg-ink px-5 py-3 text-sm font-semibold text-white">Começar a comprar</Link>
            </div>
          )}
        </Panel>

        <Panel title="Precisa de ajuda?">
          <p className="text-sm text-muted">A equipa da {store.name} responde a dúvidas sobre encomendas, trocas e devoluções.</p>
          <ul className="mt-3 text-sm font-semibold sm:mt-4 sm:space-y-2 max-sm:[&_a]:flex max-sm:[&_a]:min-h-11 max-sm:[&_a]:items-center">
            {whatsapp && <li><a href={whatsapp} target="_blank" rel="noopener" className="flex items-center gap-2 hover:text-emerald"><MessageCircle className="size-4" aria-hidden /> WhatsApp</a></li>}
            {store.email && <li><a href={`mailto:${store.email}`} className="flex items-center gap-2 break-all hover:text-emerald"><Mail className="size-4 shrink-0" aria-hidden /> {store.email}</a></li>}
            {store.phone && <li><a href={`tel:${store.phone.replace(/\s/g, '')}`} className="flex items-center gap-2 hover:text-emerald"><Phone className="size-4" aria-hidden /> {store.phone}</a></li>}
            <li><Link href={`${base}/termos#devolucoes`} className="text-cobalt hover:underline">Trocas e devoluções</Link></li>
          </ul>
        </Panel>
      </div>
    </>
  );
}
