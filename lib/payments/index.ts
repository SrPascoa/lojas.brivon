import 'server-only';
import { after } from 'next/server';
import { sendOrderEmail } from '../email';
import { getIntegration, paymentsSandbox } from '../integrations';
import { issueInvoice } from '../invoicing';
import { sendStaffOrderAlert } from '../notify';
import { adminClient } from '../supabase-server';
import { mbwayInit, mbwayStatus, multibancoInit } from './ifthenpay';
import { createCheckoutSession, stripeClient } from './stripe';

// Orquestra os pagamentos. Toda a escrita em "payments" é feita aqui (service_role);
// a passagem a "paga" é sempre feita pela função payment_confirm da BD (idempotente).

type Payment = {
  id: string; order_id: string; store_id: string; provider: string; method: string; status: string;
  amount_cents: number; mbway_phone: string | null; expires_at: string | null; provider_payment_id: string | null;
  metadata: Record<string, unknown>;
};

export type StartResult = { redirectUrl?: string; error?: string };

async function loadPayment(paymentId: string) {
  const admin = adminClient();
  const { data } = await admin.from('payments')
    .select('id, order_id, store_id, provider, method, status, amount_cents, mbway_phone, expires_at, provider_payment_id, metadata, orders (number, email, access_token, stores (name, slug))')
    .eq('id', paymentId).single();
  return data as (Payment & { orders: { number: number; email: string; access_token: string; stores: { name: string; slug: string } } }) | null;
}

/** Inicia o pagamento no fornecedor. `orderUrl` = página de confirmação absoluta (com token). */
export async function startPayment(paymentId: string, orderUrl: string): Promise<StartResult> {
  const admin = adminClient();
  const p = await loadPayment(paymentId);
  if (!p) return { error: 'Pagamento não encontrado.' };
  const label = `Encomenda #${String(p.orders.number).padStart(5, '0')} · ${p.orders.stores.name}`;
  const orderId = String(p.orders.number);

  try {
    if (p.method === 'mbway' || p.method === 'multibanco') {
      const itp = await getIntegration(p.store_id, 'ifthenpay');
      const key = p.method === 'mbway' ? itp?.secrets.mbway_key : itp?.secrets.mb_key;
      if (!key) {
        if (!paymentsSandbox) return { error: 'Este método de pagamento não está disponível.' };
        await admin.from('payments').update({
          provider_payment_id: `sandbox_${p.id}`, metadata: { sandbox: true },
          ...(p.method === 'multibanco' ? { mb_entity: '99999', mb_reference: String(Math.floor(100000000 + Math.random() * 899999999)) } : {}),
        }).eq('id', p.id);
      } else if (p.method === 'mbway') {
        const { requestId } = await mbwayInit({ key, orderId, amountCents: p.amount_cents, phone: p.mbway_phone ?? '', email: p.orders.email, description: label });
        await admin.from('payments').update({ provider_payment_id: requestId }).eq('id', p.id);
      } else {
        const days = Math.max(1, Math.round((new Date(p.expires_at ?? Date.now()).getTime() - Date.now()) / 86400000));
        const ref = await multibancoInit({ key, orderId, amountCents: p.amount_cents, description: label, expiryDays: days });
        await admin.from('payments').update({ provider_payment_id: ref.requestId, mb_entity: ref.entity, mb_reference: ref.reference }).eq('id', p.id);
      }
      // after(): o envio termina mesmo depois da resposta (numa função serverless, um "void" podia ser cortado).
      after(() => sendOrderEmail(p.order_id, 'placed', orderUrl));
      return {};
    }

    // Cartão / Apple Pay / Google Pay → Stripe Checkout
    const stripe = await getIntegration(p.store_id, 'stripe');
    if (!stripe?.secrets.secret_key) {
      if (!paymentsSandbox) return { error: 'O pagamento por cartão não está disponível.' };
      await admin.from('payments').update({ provider_payment_id: `sandbox_${p.id}`, metadata: { sandbox: true } }).eq('id', p.id);
      return {};
    }
    const sep = orderUrl.includes('?') ? '&' : '?';
    const session = await createCheckoutSession({
      secretKey: stripe.secrets.secret_key, paymentId: p.id, orderId: p.order_id, storeId: p.store_id, orderLabel: label,
      email: p.orders.email, amountCents: p.amount_cents, expiresAt: new Date(p.expires_at ?? Date.now()),
      successUrl: `${orderUrl}${sep}pago=1`, cancelUrl: orderUrl,
    });
    await admin.from('payments').update({ provider_payment_id: session.id }).eq('id', p.id);
    return { redirectUrl: session.url };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro no fornecedor de pagamentos.';
    await admin.rpc('payment_fail', { p_payment_id: p.id, p_reason: message });
    return { error: message };
  }
}

/** Marca como pago (idempotente) e envia o e-mail de confirmação só na primeira vez. */
export async function confirmPayment(paymentId: string, amountCents: number | null, providerRef: string | null, orderUrl?: string) {
  const admin = adminClient();
  const { data, error } = await admin.rpc('payment_confirm', { p_payment_id: paymentId, p_amount_cents: amountCents, p_provider_ref: providerRef });
  if (error) throw new Error(error.message);
  const result = data as { order_id: string; already: boolean };
  if (!result.already && orderUrl) after(() => sendOrderEmail(result.order_id, 'paid', orderUrl));
  // Fatura-recibo automática no programa de faturação da loja (se ligado).
  // Pagamentos simulados nunca geram faturas reais.
  if (!result.already && !providerRef?.startsWith('sandbox_')) after(() => issueInvoice(result.order_id));
  // Aviso à equipa (nova encomenda paga + stock baixo), no e-mail da loja.
  if (!result.already) after(() => sendStaffOrderAlert(result.order_id));
  return result;
}

/**
 * Consulta o estado no fornecedor quando o cliente abre a página da encomenda.
 * Garante que tudo funciona mesmo sem webhooks (ex.: em localhost) e cobre webhooks perdidos.
 */
export async function syncPayment(paymentId: string, orderUrl: string): Promise<void> {
  const p = await loadPayment(paymentId);
  if (!p || p.status !== 'pending' || !p.provider_payment_id || p.provider_payment_id.startsWith('sandbox_')) return;
  try {
    if (p.method === 'mbway') {
      const itp = await getIntegration(p.store_id, 'ifthenpay');
      if (!itp?.secrets.mbway_key) return;
      const status = await mbwayStatus(itp.secrets.mbway_key, p.provider_payment_id);
      if (status === 'paid') await confirmPayment(p.id, null, p.provider_payment_id, orderUrl);
      else if (status === 'rejected' || status === 'expired') {
        await adminClient().rpc('payment_fail', { p_payment_id: p.id, p_reason: status === 'rejected' ? 'Pagamento recusado na app MB WAY.' : 'O pedido MB WAY expirou.' });
      }
    } else if (p.provider === 'stripe') {
      const stripe = await getIntegration(p.store_id, 'stripe');
      if (!stripe?.secrets.secret_key) return;
      const session = await stripeClient(stripe.secrets.secret_key).checkout.sessions.retrieve(p.provider_payment_id);
      if (session.payment_status === 'paid') await confirmPayment(p.id, session.amount_total, session.id, orderUrl);
    }
    // Multibanco: só o callback da ifthenpay confirma (não há consulta por referência sem conta de backoffice).
  } catch (err) {
    console.error('[pagamentos] sincronização falhou:', err);
  }
}

/** Simulação de pagamento (apenas com PAYMENTS_SANDBOX). */
export async function sandboxPay(paymentId: string, orderUrl: string): Promise<void> {
  if (!paymentsSandbox) throw new Error('Modo de teste desativado.');
  const p = await loadPayment(paymentId);
  if (!p?.provider_payment_id?.startsWith('sandbox_')) throw new Error('Este pagamento não é de teste.');
  await confirmPayment(p.id, p.amount_cents, p.provider_payment_id, orderUrl);
}

/** URL absoluto da página da encomenda (domínio próprio verificado, ou loja.brivon.pt/<slug>). */
export async function orderUrlFor(orderId: string): Promise<string> {
  const admin = adminClient();
  const { data } = await admin.from('orders')
    .select('id, access_token, stores (slug, store_domains (hostname, is_primary, verified_at, deleted_at))').eq('id', orderId).single();
  const store = data?.stores as unknown as {
    slug: string; store_domains: { hostname: string; is_primary: boolean; verified_at: string | null; deleted_at: string | null }[];
  };
  const domain = store?.store_domains?.find((d) => d.is_primary && d.verified_at && !d.deleted_at)?.hostname;
  const base = domain ? `https://${domain}` : `${(process.env.SITE_URL ?? 'http://localhost:3000').replace(/\/$/, '')}/${store?.slug}`;
  return `${base}/encomenda/${orderId}?t=${data?.access_token}`;
}

/**
 * Regista o evento do webhook. Devolve null se já foi processado com sucesso (idempotência).
 * Um evento recebido antes mas que falhou volta a ser processado quando o fornecedor repete o envio
 * (a confirmação do pagamento é idempotente).
 */
export async function recordEvent(provider: 'stripe' | 'ifthenpay', eventId: string, storeId: string, type: string, payload: unknown): Promise<string | null> {
  const admin = adminClient();
  const { data } = await admin.from('payment_events')
    .upsert({ provider, event_id: eventId, store_id: storeId, event_type: type, payload }, { onConflict: 'provider,event_id', ignoreDuplicates: true })
    .select('id');
  if (data?.[0]?.id) return data[0].id;
  const { data: retry } = await admin.from('payment_events').select('id')
    .eq('provider', provider).eq('event_id', eventId).is('processed_at', null).maybeSingle();
  return retry?.id ?? null;
}

export async function finishEvent(id: string, error?: string) {
  await adminClient().from('payment_events')
    .update({ processed_at: error ? null : new Date().toISOString(), error: error ?? null, attempts: 1 }).eq('id', id);
}
