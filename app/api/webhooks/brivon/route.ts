import type Stripe from 'stripe';
import { retrieveSubscription, syncSubscription, verifyBillingEvent } from '@/lib/billing';

// Webhook da conta Stripe da Brivon (mensalidades dos planos). Configurar na Stripe: este URL +
// checkout.session.completed, checkout.session.async_payment_succeeded, customer.subscription.created/updated/deleted, invoice.paid, invoice.payment_failed.
// A conta é partilhada com a app Brivon: as subscrições que não são de lojas respondem 200 e são ignoradas.
// Cada evento volta a ler a subscrição na Stripe: a ordem de chegada e as repetições não importam.
export async function POST(request: Request) {
  let event: Stripe.Event;
  try {
    event = await verifyBillingEvent(await request.text(), request.headers.get('stripe-signature') ?? '');
  } catch {
    return new Response('Assinatura inválida', { status: 400 });
  }

  const obj = event.data.object as { object?: string; subscription?: string | { id: string } | null; parent?: { subscription_details?: { subscription?: string | { id: string } } | null } | null; id?: string };
  let subId: string | null = null;
  if (obj.object === 'subscription') subId = obj.id ?? null;
  else if (obj.object === 'checkout.session') subId = typeof obj.subscription === 'string' ? obj.subscription : obj.subscription?.id ?? null;
  else if (obj.object === 'invoice') {
    const ref = obj.parent?.subscription_details?.subscription ?? obj.subscription;
    subId = typeof ref === 'string' ? ref : ref?.id ?? null;
  }
  if (!subId) return Response.json({ received: true, ignored: true });

  try {
    const ours = await syncSubscription(await retrieveSubscription(subId));
    return Response.json(ours ? { received: true } : { received: true, ignored: true });
  } catch (err) {
    console.error('[webhook brivon]', err instanceof Error ? err.message : err);
    return new Response('Erro a processar', { status: 500 }); // a Stripe volta a tentar
  }
}
