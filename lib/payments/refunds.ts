import 'server-only';
import { after } from 'next/server';
import { getIntegration } from '../integrations';
import { issueCreditNote } from '../invoicing';
import { sendRefundEmail } from '../notify';
import { adminClient } from '../supabase-server';
import { orderUrlFor } from './index';
import { stripeClient } from './stripe';

// Reembolsos no fornecedor. A BD já validou e reservou o valor (refund_begin); aqui devolve-se
// o dinheiro e fecha-se o reembolso (refund_finish), que atualiza pagamento, encomenda e stock.
// Repetir com o mesmo reembolso é seguro: a Stripe usa a chave de idempotência refund-<id>.

export type RefundTicket = {
  refund_id: string; payment_id: string | null; provider: 'stripe' | 'ifthenpay' | 'easypay' | null; method: string;
  provider_payment_id: string | null; amount_cents: number; total_refund_cents?: number; gift_card_cents?: number; manual: boolean;
};

type ProviderResult = { ok: true; ref: string | null } | { ok: false; error: string };

async function refundAtProvider(storeId: string, t: RefundTicket): Promise<ProviderResult> {
  if (t.manual || t.amount_cents <= 0) return { ok: true, ref: null };
  if (!t.provider_payment_id) return { ok: false, error: 'O pagamento não tem referência no fornecedor. Faça o reembolso à mão (transferência) e marque-o como manual.' };
  if (t.provider_payment_id.startsWith('sandbox_')) return { ok: true, ref: `sandbox_re_${t.refund_id}` };

  if (t.provider === 'stripe') {
    const stripe = await getIntegration(storeId, 'stripe');
    if (!stripe?.secrets.secret_key) return { ok: false, error: 'A Stripe não está ligada nesta loja.' };
    const client = stripeClient(stripe.secrets.secret_key);
    // Guardamos o id da sessão do Checkout; o reembolso é feito sobre o PaymentIntent dela.
    let paymentIntent = t.provider_payment_id;
    if (paymentIntent.startsWith('cs_')) {
      const session = await client.checkout.sessions.retrieve(paymentIntent);
      const pi = session.payment_intent;
      if (!pi) return { ok: false, error: 'A sessão da Stripe não tem pagamento associado.' };
      paymentIntent = typeof pi === 'string' ? pi : pi.id;
    }
    const refund = await client.refunds.create(
      { payment_intent: paymentIntent, amount: t.amount_cents, metadata: { refund_id: t.refund_id, payment_id: t.payment_id } },
      { idempotencyKey: `refund-${t.refund_id}` },
    );
    if (refund.status === 'failed' || refund.status === 'canceled') return { ok: false, error: `A Stripe recusou o reembolso (${refund.failure_reason ?? refund.status}).` };
    return { ok: true, ref: refund.id };
  }

  if (t.provider === 'ifthenpay') {
    // API de reembolsos da ifthenpay: precisa da chave de backoffice da conta (Integrações → ifthenpay).
    const itp = await getIntegration(storeId, 'ifthenpay');
    const key = itp?.secrets.backoffice_key;
    if (!key) return { ok: false, error: 'Para reembolsar MB WAY/Multibanco pela ifthenpay, acrescente a "backoffice_key" nas Integrações. Em alternativa, devolva por transferência e marque como manual.' };
    const res = await fetch('https://ifthenpay.com/api/endpoint/payments/refund', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, cache: 'no-store',
      body: JSON.stringify({ backofficekey: key, requestId: t.provider_payment_id, amount: (t.amount_cents / 100).toFixed(2) }),
    });
    const body = await res.json().catch(() => ({})) as { Code?: string | number; Message?: string };
    if (String(body.Code) !== '1') return { ok: false, error: `A ifthenpay recusou o reembolso: ${body.Message ?? `HTTP ${res.status}`}.` };
    return { ok: true, ref: `itp_${t.refund_id}` };
  }

  return { ok: false, error: 'Este fornecedor não suporta reembolsos automáticos. Devolva por transferência e marque como manual.' };
}

/** Devolve o dinheiro e fecha o reembolso. Avisa o cliente por e-mail quando corre bem. */
export async function executeRefund(storeId: string, ticket: RefundTicket): Promise<{ ok: true } | { ok: false; error: string }> {
  let result: ProviderResult;
  try {
    result = await refundAtProvider(storeId, ticket);
  } catch (err) {
    // Erro de rede ou do fornecedor: o reembolso fica pendente e pode ser repetido em segurança.
    const message = err instanceof Error ? err.message : 'Erro no fornecedor de pagamentos.';
    console.error('[reembolso]', message);
    return { ok: false, error: `${message} O reembolso ficou pendente: tente concluir de novo.` };
  }
  const admin = adminClient();
  const { data, error } = await admin.rpc('refund_finish', {
    p_refund_id: ticket.refund_id, p_ok: result.ok, p_provider_refund_id: result.ok ? result.ref : null,
    p_error: result.ok ? null : result.error,
  });
  if (error) return { ok: false, error: 'O dinheiro foi devolvido, mas não foi possível registar o reembolso. Tente concluir de novo.' };
  if (!result.ok) return { ok: false, error: result.error };
  const done = data as { order_id: string; already: boolean };
  const emailAmount = ticket.total_refund_cents ?? ticket.amount_cents;
  if (!done.already) {
    after(async () => sendRefundEmail(done.order_id, ticket.refund_id, emailAmount, await orderUrlFor(done.order_id)));
    after(() => issueCreditNote(ticket.refund_id));
  }
  return { ok: true };
}

/** Bilhete de um reembolso pendente (para "Concluir" um que ficou a meio). */
export async function pendingTicket(refundId: string): Promise<RefundTicket | null> {
  const { data } = await adminClient().from('refunds')
    .select('id, amount_cents, gift_card_cents, manual, status, payment_id, payments (provider, method, provider_payment_id)').eq('id', refundId).single();
  if (!data || data.status !== 'pending') return null;
  const p = data.payments as unknown as { provider: RefundTicket['provider']; method: string; provider_payment_id: string | null } | null;
  const gcCents = (data.gift_card_cents as number | null) ?? 0;
  return {
    refund_id: data.id, payment_id: data.payment_id, provider: p?.provider ?? null, method: p?.method ?? 'gift_card',
    provider_payment_id: p?.provider_payment_id ?? null, amount_cents: data.amount_cents - gcCents,
    total_refund_cents: data.amount_cents, gift_card_cents: gcCents, manual: data.manual,
  };
}
