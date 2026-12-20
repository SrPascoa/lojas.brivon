import 'server-only';
import Stripe from 'stripe';

// Stripe com a conta da própria empresa (chave secreta guardada no Vault da loja).
// Usamos o Stripe Checkout (página alojada): cartão, Apple Pay e Google Pay sem tratarmos dados de cartão.

export function stripeClient(secretKey: string): Stripe {
  return new Stripe(secretKey, { appInfo: { name: 'Lojas Brivon' } });
}

export async function createCheckoutSession(opts: {
  secretKey: string; paymentId: string; orderId: string; storeId: string; orderLabel: string; email: string;
  amountCents: number; successUrl: string; cancelUrl: string; expiresAt: Date;
}): Promise<{ id: string; url: string }> {
  const stripe = stripeClient(opts.secretKey);
  // A Stripe exige que a sessão dure pelo menos 30 minutos.
  const expires = Math.max(Math.floor(opts.expiresAt.getTime() / 1000), Math.floor(Date.now() / 1000) + 31 * 60);
  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    allowed_payment_method_types: ['card'], // inclui Apple Pay e Google Pay; MB WAY e Multibanco vão pela ifthenpay
    customer_email: opts.email,
    client_reference_id: opts.paymentId,
    locale: 'pt',
    line_items: [{
      quantity: 1,
      price_data: { currency: 'eur', unit_amount: opts.amountCents, product_data: { name: opts.orderLabel } },
    }],
    metadata: { payment_id: opts.paymentId, order_id: opts.orderId, store_id: opts.storeId },
    payment_intent_data: { metadata: { payment_id: opts.paymentId, order_id: opts.orderId, store_id: opts.storeId } },
    success_url: opts.successUrl,
    cancel_url: opts.cancelUrl,
    expires_at: Math.min(expires, Math.floor(Date.now() / 1000) + 23 * 3600),
  }, { idempotencyKey: `checkout-${opts.paymentId}` });
  if (!session.url) throw new Error('A Stripe não devolveu o link de pagamento.');
  return { id: session.id, url: session.url };
}
