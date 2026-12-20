import type { Metadata } from 'next';
import { CheckCircle2, Clock, Smartphone, XCircle } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { canSendEmail } from '@/lib/email';
import { formatPrice } from '@/lib/format';
import { availablePaymentMethods } from '@/lib/integrations';
import { UUID_RE } from '@/lib/painel';
import { orderUrlFor, syncPayment } from '@/lib/payments';
import { getStoreBySlug, storeBase } from '@/lib/stores';
import { isSupabaseConfigured, publicClient } from '@/lib/supabase';
import { serverClient } from '@/lib/supabase-server';
import { simulatePayment } from '../../actions';
import { TrackPurchase } from '@/components/store/consent';
import { OrderReturns } from '@/components/store/order-returns';
import { AutoRefresh, RetryPayment } from './client';

export const metadata: Metadata = { title: 'A sua encomenda', robots: { index: false } };

type PublicOrder = {
  id: string; number: number; status: string; placed_at: string; email: string; expires_at: string | null;
  subtotal_cents: number; discount_cents: number; shipping_cents: number; tax_cents: number; total_cents: number;
  gift_card_cents?: number; payable_cents?: number;
  coupon_code: string | null; shipping: { name?: string } | null;
  address: { name: string; line1: string; line2?: string; postal_code: string; city: string; country: string };
  items: { name: string; label: string | null; quantity: number; total_cents: number }[];
  payment: { id: string; method: string; status: string; amount_cents: number; mb_entity: string | null; mb_reference: string | null;
    expires_at: string | null; mbway_phone: string | null; failure_reason: string | null; sandbox: boolean } | null;
  shipment: { carrier: string; tracking_number: string | null; tracking_url: string | null } | null;
};

const dateTime = new Intl.DateTimeFormat('pt-PT', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Lisbon' });

export default async function OrderPage({ params, searchParams }: {
  params: Promise<{ store: string; orderId: string }>; searchParams: Promise<{ t?: string; pago?: string }>;
}) {
  const { store: slug, orderId } = await params;
  const { t = '', pago } = await searchParams;
  const store = await getStoreBySlug(slug);
  if (!store || !isSupabaseConfigured || !UUID_RE.test(orderId) || !UUID_RE.test(t)) notFound();
  const base = await storeBase(store.slug);
  const db = publicClient()!;

  const load = async () => (await db.rpc('order_public', { p_order_id: orderId, p_token: t })).data as PublicOrder | null;
  let order = await load();
  if (!order) notFound();
  // Sem webhooks (ex.: localhost) ou se um webhook se perdeu: confirma diretamente no fornecedor.
  if (order.status === 'pending' && order.payment?.status === 'pending') {
    await syncPayment(order.payment.id, await orderUrlFor(orderId));
    order = (await load())!;
  }

  const p = order.payment;
  const number = `#${String(order.number).padStart(5, '0')}`;
  const pending = order.status === 'pending';
  const failed = pending && p && ['failed', 'cancelled', 'expired'].includes(p.status);
  const waitingMbway = pending && p?.method === 'mbway' && p.status === 'pending';
  const waitingCard = pending && p?.method !== 'mbway' && p?.method !== 'multibanco' && p?.status === 'pending';
  const [methods, emails, { data: claims }] = await Promise.all([
    pending ? availablePaymentMethods(store.id) : [], canSendEmail(store.id), (await serverClient()).auth.getClaims(),
  ]);
  const signedIn = Boolean(claims?.claims && !claims.claims.is_anonymous);

  return (
    <main className="mx-auto max-w-3xl px-4 py-5 sm:px-6 sm:py-10">
      {(waitingMbway || (waitingCard && pago)) && <AutoRefresh seconds={4} />}
      {!pending && order.status !== 'cancelled' && <TrackPurchase orderId={order.id} number={order.number} valueCents={order.total_cents} />}

      <section className="rounded-card border border-line bg-surface p-5 text-center sm:p-8">
        {order.status === 'cancelled' ? (
          <>
            <XCircle className="mx-auto size-12 text-muted" />
            <h1 className="mt-3 text-2xl font-semibold">Encomenda {number} cancelada</h1>
            <p className="mt-2 text-muted">O pagamento não foi concluído a tempo e os artigos voltaram ao stock.</p>
          </>
        ) : order.status === 'refunded' ? (
          <>
            <CheckCircle2 className="mx-auto size-12 text-muted" />
            <h1 className="mt-3 text-2xl font-semibold">Encomenda {number} reembolsada</h1>
            <p className="mt-2 text-muted">O valor foi devolvido pelo mesmo meio de pagamento. Pode demorar alguns dias úteis a aparecer na sua conta.</p>
          </>
        ) : !pending ? (
          <>
            <CheckCircle2 className="mx-auto size-12 text-emerald" />
            <h1 className="mt-3 text-2xl font-semibold">Obrigado! Encomenda {number} confirmada</h1>
            <p className="mt-2 text-muted">{emails ? `Enviámos a confirmação para ${order.email}.` : 'Guarde esta página: tem aqui o estado e o resumo da encomenda.'} {order.status === 'paid' || order.status === 'processing' ? 'Vamos preparar a sua encomenda.' : ''}</p>
            {order.shipment?.tracking_number && (
              <p className="mt-3 text-sm">Seguimento {order.shipment.carrier.toUpperCase()}:{' '}
                {order.shipment.tracking_url
                  ? <a href={order.shipment.tracking_url} className="font-semibold underline" target="_blank" rel="noopener">{order.shipment.tracking_number}</a>
                  : <strong>{order.shipment.tracking_number}</strong>}
              </p>
            )}
          </>
        ) : p?.method === 'multibanco' && p.mb_reference ? (
          <>
            <Clock className="mx-auto size-12 text-cobalt" />
            <h1 className="mt-3 text-2xl font-semibold">Encomenda {number} reservada</h1>
            <p className="mt-2 text-muted">Pague por Multibanco ou homebanking com os dados abaixo.</p>
            <dl className="mx-auto mt-6 grid max-w-sm grid-cols-2 gap-3 rounded-xl bg-sky-50 p-4 text-left sm:p-5">
              <dt className="text-sm text-muted">Entidade</dt><dd className="tnum text-right text-lg font-bold">{p.mb_entity}</dd>
              <dt className="text-sm text-muted">Referência</dt><dd className="tnum text-right text-lg font-bold">{p.mb_reference.replace(/(\d{3})(?=\d)/g, '$1 ')}</dd>
              <dt className="text-sm text-muted">Valor</dt><dd className="tnum text-right text-lg font-bold">{formatPrice(p.amount_cents)}</dd>
            </dl>
            {p.expires_at && <p className="mt-3 text-sm text-muted">Pague até {dateTime.format(new Date(p.expires_at))}. Depois disso, a reserva é cancelada.</p>}
          </>
        ) : waitingMbway ? (
          <>
            <Smartphone className="mx-auto size-12 animate-pulse text-cobalt" />
            <h1 className="mt-3 text-2xl font-semibold">Confirme o pagamento no MB WAY</h1>
            <p className="mt-2 text-muted">Enviámos um pedido de {formatPrice(p!.amount_cents)} para o telemóvel {p!.mbway_phone}. Tem 4 minutos para o aceitar na app.</p>
            <p className="mt-2 text-xs text-muted">Esta página atualiza-se sozinha.</p>
          </>
        ) : failed ? (
          <>
            <XCircle className="mx-auto size-12 text-red-600" />
            <h1 className="mt-3 text-2xl font-semibold">O pagamento não foi concluído</h1>
            <p className="mt-2 text-muted">{p?.failure_reason ?? 'Pode tentar outra vez ou escolher outro método.'} A encomenda {number} continua reservada.</p>
          </>
        ) : (
          <>
            <Clock className="mx-auto size-12 text-cobalt" />
            <h1 className="mt-3 text-2xl font-semibold">{pago ? 'A confirmar o pagamento…' : `Encomenda ${number} à espera de pagamento`}</h1>
            <p className="mt-2 text-muted">{pago ? 'Pode demorar alguns segundos.' : 'O pagamento ainda não foi concluído.'}</p>
          </>
        )}

        {pending && p?.sandbox && p.status === 'pending' && (
          <form action={simulatePayment.bind(null, store.slug, order.id, t, p.id)} className="mt-6">
            <button className="rounded-lg bg-amber px-5 py-3 max-sm:w-full text-sm font-semibold text-white hover:brightness-110">
              Simular pagamento (modo de teste)
            </button>
          </form>
        )}
      </section>

      {pending && (failed || waitingCard) && methods.length > 0 && (
        <section className="mt-4 rounded-card border border-line bg-surface p-4 sm:mt-6 sm:p-6">
          <h2 className="mb-4 text-lg font-semibold">Pagar de outra forma</h2>
          <RetryPayment slug={store.slug} orderId={order.id} token={t} methods={methods.map(({ method, label }) => ({ method, label }))} />
        </section>
      )}

      <OrderReturns slug={store.slug} settings={store.settings} orderId={order.id} token={t}
        wrap={(c) => (
          <section className="mt-4 rounded-card border border-line bg-surface p-4 sm:mt-6 sm:p-6">
            <h2 className="mb-4 text-lg font-semibold">Devoluções e reembolsos</h2>{c}
          </section>
        )} />

      <section className="mt-4 rounded-card border border-line bg-surface p-4 sm:mt-6 sm:p-6">
        <h2 className="text-lg font-semibold">Resumo da encomenda {number}</h2>
        <ul className="mt-4 space-y-2 text-sm">
          {order.items.map((i, k) => (
            <li key={k} className="flex justify-between gap-3">
              <span>{i.quantity} × {i.name}{i.label && <span className="text-muted"> · {i.label}</span>}</span>
              <span className="tnum">{formatPrice(i.total_cents)}</span>
            </li>
          ))}
        </ul>
        <dl className="mt-4 space-y-1.5 border-t border-line pt-4 text-sm">
          <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd className="tnum">{formatPrice(order.subtotal_cents)}</dd></div>
          {order.discount_cents > 0 && <div className="flex justify-between text-emerald"><dt>Desconto {order.coupon_code}</dt><dd className="tnum">−{formatPrice(order.discount_cents)}</dd></div>}
          <div className="flex justify-between"><dt className="text-muted">Portes {order.shipping?.name && `· ${order.shipping.name}`}</dt><dd className="tnum">{order.shipping_cents ? formatPrice(order.shipping_cents) : 'Grátis'}</dd></div>
          <div className="flex justify-between font-semibold"><dt>Total</dt><dd className="tnum">{formatPrice(order.total_cents)}</dd></div>
          {!!order.gift_card_cents && (
            <div className="flex justify-between text-emerald"><dt>Pago com cartão-oferta</dt><dd className="tnum">−{formatPrice(order.gift_card_cents)}</dd></div>
          )}
          <p className="text-xs text-muted">Inclui {formatPrice(order.tax_cents)} de IVA.</p>
        </dl>
        <div className="mt-4 border-t border-line pt-4 text-sm">
          <p className="font-semibold">Entrega</p>
          <p className="text-muted">{order.address.name}<br />{order.address.line1}{order.address.line2 && `, ${order.address.line2}`}<br />{order.address.postal_code} {order.address.city} · {order.address.country}</p>
        </div>
      </section>
      {!signedIn && (
        <section className="mt-4 rounded-card border border-line bg-surface p-4 text-center sm:mt-6 sm:p-6">
          <h2 className="font-semibold">Acompanhe todas as suas encomendas</h2>
          <p className="mt-1 text-sm text-muted">Crie conta com {order.email} (ou entre com o Google) e encontra esta e as próximas encomendas em &quot;A minha conta&quot;.</p>
          <Link href={`${base}/conta/entrar?registo=1`} className="mt-4 inline-block rounded-lg border border-line-strong px-5 py-3 text-sm max-sm:w-full sm:py-2.5 font-semibold hover:bg-elevated">Criar conta</Link>
        </section>
      )}
      <p className="mt-4 flex flex-wrap justify-center gap-x-6 text-sm sm:mt-6 max-sm:*:py-3">
        {signedIn && <Link href={`${base}/conta`} className="text-muted hover:text-ink">← As minhas encomendas</Link>}
        <Link href={base || '/'} className="text-muted hover:text-ink">{signedIn ? 'Voltar à loja' : '← Voltar à loja'}</Link>
      </p>
    </main>
  );
}
