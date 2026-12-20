import type Stripe from 'stripe';
import { getIntegration } from '@/lib/integrations';
import { UUID_RE } from '@/lib/painel';
import { confirmPayment, finishEvent, orderUrlFor, recordEvent } from '@/lib/payments';
import { stripeClient } from '@/lib/payments/stripe';
import { adminClient } from '@/lib/supabase-server';

// Webhook da conta Stripe de cada loja. Configurar na Stripe: este URL + eventos
// checkout.session.completed, checkout.session.async_payment_succeeded, checkout.session.expired
// e charge.refunded (reembolsos feitos diretamente no painel da Stripe ficam registados aqui).
export async function POST(request: Request, { params }: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await params;
  if (!UUID_RE.test(storeId)) return new Response('Loja inválida', { status: 404 });
  const stripe = await getIntegration(storeId, 'stripe');
  if (!stripe?.secrets.secret_key || !stripe.secrets.webhook_secret) return new Response('Stripe não configurado', { status: 404 });

  let event: Stripe.Event;
  try {
    event = await stripeClient(stripe.secrets.secret_key).webhooks.constructEventAsync(
      await request.text(), request.headers.get('stripe-signature') ?? '', stripe.secrets.webhook_secret,
    );
  } catch {
    return new Response('Assinatura inválida', { status: 400 });
  }

  const eventRow = await recordEvent('stripe', event.id, storeId, event.type, event.data.object);
  if (!eventRow) return Response.json({ received: true, duplicate: true });

  try {
    if (event.type.startsWith('checkout.session.')) {
      const session = event.data.object as Stripe.Checkout.Session;
      const paymentId = session.client_reference_id ?? session.metadata?.payment_id;
      if (paymentId && UUID_RE.test(paymentId)) {
        const { data: payment } = await adminClient().from('payments').select('id, order_id')
          .eq('id', paymentId).eq('store_id', storeId).maybeSingle();
        if (payment) {
          const paid = event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded';
          if (paid && session.payment_status === 'paid') {
            await confirmPayment(payment.id, session.amount_total, session.id, await orderUrlFor(payment.order_id));
          } else if (event.type === 'checkout.session.expired' || event.type === 'checkout.session.async_payment_failed') {
            await adminClient().rpc('payment_fail', { p_payment_id: payment.id, p_reason: 'Sessão de pagamento Stripe expirada ou recusada.' });
          }
        }
      }
    }
    if (event.type === 'charge.refunded') {
      const charge = event.data.object as Stripe.Charge;
      const pi = typeof charge.payment_intent === 'string' ? charge.payment_intent : charge.payment_intent?.id;
      if (pi) {
        const intent = await stripeClient(stripe.secrets.secret_key).paymentIntents.retrieve(pi);
        const paymentId = intent.metadata?.payment_id;
        const latest = charge.refunds?.data?.[0]?.id ?? `${charge.id}-${charge.amount_refunded}`;
        if (paymentId && UUID_RE.test(paymentId)) {
          const { data: payment } = await adminClient().from('payments').select('id').eq('id', paymentId).eq('store_id', storeId).maybeSingle();
          if (payment) {
            const { error } = await adminClient().rpc('refund_sync_external', {
              p_payment_id: payment.id, p_total_refunded_cents: charge.amount_refunded, p_provider_refund_id: latest,
            });
            if (error) throw new Error(error.message);
          }
        }
      }
    }
    await finishEvent(eventRow);
    return Response.json({ received: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await finishEvent(eventRow, message);
    console.error('[webhook stripe]', message);
    return new Response('Erro a processar', { status: 500 }); // a Stripe volta a tentar
  }
}
