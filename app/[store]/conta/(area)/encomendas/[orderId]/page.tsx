import { ArrowLeft, CreditCard, FileText, LifeBuoy, Truck } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { countryName } from '@/lib/countries';
import { requireCustomer } from '@/lib/customer-auth';
import { formatPrice } from '@/lib/format';
import { UUID_RE } from '@/lib/painel';
import { assetUrl } from '@/lib/supabase';
import { whatsappLink } from '@/lib/verticals';
import { OrderReturns } from '@/components/store/order-returns';
import { BuyAgainButton, ReviewForm } from '../../../forms';
import { OrderProgress, PAYMENT_LABELS, Panel, STATUS, StatusBadge, dateTime, orderNumber } from '../../../ui';

type Address = { name?: string; line1?: string; line2?: string | null; postal_code?: string; city?: string; country?: string; phone?: string | null };
type Order = {
  id: string; number: number; status: string; placed_at: string; email: string; access_token: string;
  subtotal_cents: number; discount_cents: number; shipping_cents: number; tax_cents: number; total_cents: number;
  coupon_code: string | null; shipping: { name?: string; min_days?: number | null; max_days?: number | null } | null;
  shipping_address: Address; billing_address: Address; nif: string | null; customer_note: string | null;
  invoice_number: string | null; invoice_url: string | null;
  items: { product_id: string; variant_id: string | null; name: string; label: string | null; quantity: number; unit_price_cents: number;
    total_cents: number; slug: string | null; image: string | null; review: { rating: number; status: string } | null }[];
  history: { status: string; at: string }[];
  payment: { method: string; status: string; amount_cents: number; paid_at: string | null } | null;
  shipment: { carrier: string; service: string | null; tracking_number: string | null; tracking_url: string | null; status: string;
    shipped_at: string | null; delivered_at: string | null } | null;
};

function AddressBlock({ title, a, extra }: { title: string; a: Address; extra?: string | null }) {
  return (
    <div className="text-sm">
      <p className="font-semibold">{title}</p>
      <p className="mt-1 leading-relaxed text-muted">
        {a.name}<br />{a.line1}{a.line2 && `, ${a.line2}`}<br />{a.postal_code} {a.city}<br />{countryName(a.country ?? '')}
        {a.phone && <><br />{a.phone}</>}{extra && <><br />{extra}</>}
      </p>
    </div>
  );
}

export default async function OrderDetailPage({ params }: { params: Promise<{ store: string; orderId: string }> }) {
  const { store: slug, orderId } = await params;
  if (!UUID_RE.test(orderId)) notFound();
  const me = await requireCustomer(slug, `/conta/encomendas/${orderId}`);
  const { store, base } = me;
  const { data } = await me.db.rpc('my_order', { p_order_id: orderId });
  const o = data as Order | null;
  if (!o) notFound();

  const number = orderNumber(o.number);
  const units = o.items.reduce((n, i) => n + i.quantity, 0);
  const reviewable = ['paid', 'processing', 'shipped', 'delivered'].includes(o.status);


  // Ajuda e devoluções: e-mail (ou WhatsApp) da loja com o número da encomenda já escrito.
  const contact = (subject: string, body: string) => store.email
    ? `mailto:${store.email}?subject=${encodeURIComponent(`${subject} ${number}`)}&body=${encodeURIComponent(body)}`
    : whatsappLink(store.settings.whatsapp)?.concat(`?text=${encodeURIComponent(`${subject} ${number}. ${body}`)}`) ?? null;
  const helpLink = contact('Ajuda com a encomenda', 'Olá! Preciso de ajuda com a minha encomenda.\n\n');

  return (
    <>
      <Link href={`${base}/conta/encomendas`} className="mb-1 inline-flex min-h-11 items-center gap-1.5 text-sm text-muted hover:text-ink sm:mb-4 sm:min-h-0">
        <ArrowLeft className="size-4" aria-hidden /> Encomendas
      </Link>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-2xl font-semibold sm:text-3xl">Encomenda {number} <StatusBadge status={o.status} /></h1>
          <p className="mt-1 text-sm text-muted">Feita a {dateTime.format(new Date(o.placed_at))} · {units} {units === 1 ? 'artigo' : 'artigos'} · {formatPrice(o.total_cents)}</p>
        </div>
        <div className="flex flex-wrap gap-2 max-sm:w-full max-sm:*:w-full">
          {o.status === 'pending' && (
            <Link href={`${base}/encomenda/${o.id}?t=${o.access_token}`} className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-ink px-5 text-sm font-semibold text-white hover:brightness-125">
              <CreditCard className="size-4" aria-hidden /> Pagar agora
            </Link>
          )}
          {o.status !== 'pending' && <BuyAgainButton slug={store.slug} orderId={o.id} />}
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-6">
          {o.status === 'cancelled' || o.status === 'refunded' ? (
            <Panel>
              <p className="text-sm text-muted">{o.status === 'cancelled'
                ? 'Esta encomenda foi cancelada. Se chegou a pagar, o valor é devolvido pelo mesmo meio de pagamento.'
                : 'Esta encomenda foi reembolsada.'}</p>
            </Panel>
          ) : (
            <Panel>
              <OrderProgress status={o.status} history={o.history} />
              {o.shipment && (o.shipment.tracking_number || o.shipment.shipped_at) && (
                <div className="mt-6 flex flex-wrap items-center gap-3 rounded-lg bg-elevated p-4 text-sm">
                  <Truck className="size-5 text-cobalt" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <strong>{o.shipment.carrier === 'pickup' ? 'Levantamento' : o.shipment.carrier.toUpperCase()}</strong>
                    {o.shipment.tracking_number && <> · {o.shipment.tracking_number}</>}
                    {o.shipment.shipped_at && <span className="block text-muted">Enviada a {dateTime.format(new Date(o.shipment.shipped_at))}</span>}
                  </span>
                  {o.shipment.tracking_url && (
                    <a href={o.shipment.tracking_url} target="_blank" rel="noopener" className="rounded-lg bg-ink px-4 py-3 text-center font-semibold text-white max-sm:w-full sm:py-2">Seguir envio</a>
                  )}
                </div>
              )}
              {o.status === 'pending' && <p className="mt-6 text-sm text-amber">O pagamento ainda não foi recebido. Os artigos ficam reservados durante o prazo de pagamento.</p>}
            </Panel>
          )}

          <Panel title="Artigos">
            <ul className="divide-y divide-line">
              {o.items.map((i) => {
                const img = assetUrl(i.image);
                const name = <span className="font-semibold">{i.name}</span>;
                return (
                  <li key={`${i.product_id}-${i.variant_id}`} className="flex gap-3 py-4 first:pt-0 last:pb-0 sm:gap-4">
                    <div className="size-16 shrink-0 overflow-hidden rounded-lg bg-elevated sm:size-20">
                      {img && <Image src={img} alt="" width={80} height={80} className="size-full object-cover" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex justify-between gap-3">
                        <div className="min-w-0">
                          {i.slug ? <Link href={`${base}/produto/${i.slug}`} className="hover:underline">{name}</Link> : name}
                          {i.label && <p className="text-sm text-muted">{i.label}</p>}
                          <p className="tnum text-sm text-muted">{i.quantity} × {formatPrice(i.unit_price_cents)}</p>
                        </div>
                        <p className="tnum shrink-0 font-semibold">{formatPrice(i.total_cents)}</p>
                      </div>
                      {reviewable && (
                        <div className="mt-2">
                          {i.review
                            ? <p className="text-sm text-muted">Avaliou com {i.review.rating} ★ · {i.review.status === 'approved' ? 'publicada' : i.review.status === 'pending' ? 'a aguardar aprovação' : 'não publicada'}</p>
                            : <ReviewForm slug={store.slug} productId={i.product_id} productName={i.name} />}
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </Panel>

          <OrderReturns slug={store.slug} settings={store.settings} orderId={o.id} token={o.access_token}
            wrap={(c) => <Panel title="Devoluções e reembolsos">{c}</Panel>} />

          <Panel title="Histórico">
            <ol className="relative space-y-4 border-l border-line pl-5">
              {[...o.history].reverse().map((h, k) => (
                <li key={k} className="text-sm">
                  <span className={`absolute -left-[5px] mt-1.5 size-2.5 rounded-full ${k === 0 ? 'bg-emerald' : 'bg-line-strong'}`} aria-hidden />
                  <p className="font-semibold">{STATUS[h.status]?.label ?? h.status}</p>
                  <p className="text-muted">{dateTime.format(new Date(h.at))}</p>
                </li>
              ))}
            </ol>
          </Panel>
        </div>

        <div className="space-y-6">
          <Panel title="Resumo">
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd className="tnum">{formatPrice(o.subtotal_cents)}</dd></div>
              {o.discount_cents > 0 && <div className="flex justify-between text-emerald"><dt>Desconto {o.coupon_code}</dt><dd className="tnum">−{formatPrice(o.discount_cents)}</dd></div>}
              <div className="flex justify-between"><dt className="text-muted">Portes{o.shipping?.name && ` · ${o.shipping.name}`}</dt><dd className="tnum">{o.shipping_cents ? formatPrice(o.shipping_cents) : 'Grátis'}</dd></div>
              <div className="flex justify-between border-t border-line pt-2 text-base font-semibold"><dt>Total</dt><dd className="tnum">{formatPrice(o.total_cents)}</dd></div>
              <p className="text-xs text-muted">Inclui {formatPrice(o.tax_cents)} de IVA.</p>
            </dl>
            {o.payment && (
              <p className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4 text-sm">
                <CreditCard className="size-4 text-muted" aria-hidden />
                {PAYMENT_LABELS[o.payment.method] ?? o.payment.method}
                {o.payment.paid_at && <span className="text-muted">· pago a {dateTime.format(new Date(o.payment.paid_at))}</span>}
              </p>
            )}
            {(o.invoice_number || o.invoice_url) && (
              <p className="mt-3 flex items-center gap-2 text-sm">
                <FileText className="size-4 text-muted" aria-hidden />
                {o.invoice_url
                  ? <a href={o.invoice_url} target="_blank" rel="noopener" className="font-semibold text-cobalt hover:underline">Fatura {o.invoice_number}</a>
                  : <a href={`${base}/conta/encomendas/${o.id}/fatura`} target="_blank" rel="noopener" className="font-semibold text-cobalt hover:underline">Fatura {o.invoice_number} (PDF)</a>}
              </p>
            )}
          </Panel>

          <Panel>
            <div className="space-y-5">
              <AddressBlock title="Entrega" a={o.shipping_address} />
              <AddressBlock title="Faturação" a={o.billing_address} extra={o.nif ? `NIF ${o.nif}` : null} />
              {o.customer_note && <div className="text-sm"><p className="font-semibold">Nota</p><p className="mt-1 text-muted">{o.customer_note}</p></div>}
            </div>
          </Panel>

          <Panel title="Precisa de ajuda?">
            <ul className="text-sm font-semibold sm:space-y-3 max-sm:[&_a]:flex max-sm:[&_a]:min-h-11 max-sm:[&_a]:items-center">
              {helpLink && <li><a href={helpLink} className="flex items-center gap-2 hover:text-emerald"><LifeBuoy className="size-4" aria-hidden /> Contactar a loja</a></li>}
              <li><Link href={`${base}/encomenda/${o.id}?t=${o.access_token}`} className="font-normal text-muted hover:text-ink">Página pública da encomenda</Link></li>
            </ul>
          </Panel>
        </div>
      </div>
    </>
  );
}
