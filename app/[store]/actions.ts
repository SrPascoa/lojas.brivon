'use server';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { after } from 'next/server';
import { availablePaymentMethods } from '@/lib/integrations';
import { sendOrderEmail } from '@/lib/email';
import { issueInvoice } from '@/lib/invoicing';
import { UUID_RE } from '@/lib/painel';
import { sandboxPay, startPayment } from '@/lib/payments';
import { getStoreBySlug } from '@/lib/stores';
import { isSupabaseConfigured, publicClient } from '@/lib/supabase';
import { serverClient } from '@/lib/supabase-server';
import { STORE_BASE_HEADER } from '@/lib/tenant';
import { sendReturnEmail, sendStaffOrderAlert } from '@/lib/notify';
import { storeTheme } from '@/lib/verticals';

// Ações da loja (clientes). Visitantes recebem uma sessão anónima do Supabase na primeira
// vez que adicionam algo ao cesto; ao criar conta mais tarde, o cesto mantém-se.

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

async function session() {
  const db = await serverClient();
  const { data } = await db.auth.getUser();
  if (!data.user) {
    const { error } = await db.auth.signInAnonymously();
    if (error) throw new Error('Não foi possível iniciar a sessão. Tente novamente.');
  }
  return db;
}

// Mensagens das funções da BD (código PT001) são para o cliente; o resto fica genérico.
function friendly(error: { code?: string; message: string } | null, fallback: string): string {
  return error?.code === 'PT001' ? error.message : fallback;
}

async function storeById(slug: string) {
  const store = await getStoreBySlug(slug);
  if (!store) throw new Error('Loja não encontrada.');
  return store;
}

// Origem do pedido (domínio próprio ou plataforma) e prefixo da loja, para links absolutos.
async function storeUrl(slug: string): Promise<string> {
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3000';
  const proto = h.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https');
  const base = h.get(STORE_BASE_HEADER) ?? `/${slug}`;
  return `${proto}://${host}${base}`;
}

export type Cart = {
  items: {
    item_id: string; variant_id: string; product_id: string; slug: string; name: string; sku: string;
    options: Record<string, string>; quantity: number; unit_price_cents: number; compare_at_price_cents: number | null;
    line_total_cents: number; available: number; image: string | null;
  }[];
  count: number; subtotal_cents: number; weight_g: number;
};

export async function addToCart(slug: string, variantId: string, quantity: number): Promise<Result<{ count: number }>> {
  if (!isSupabaseConfigured) return { ok: false, error: 'O cesto precisa da base de dados (modo demonstração).' };
  if (!UUID_RE.test(variantId)) return { ok: false, error: 'Produto inválido.' };
  try {
    const store = await storeById(slug);
    const db = await session();
    const { data, error } = await db.rpc('cart_set_item', {
      p_store_id: store.id, p_variant_id: variantId, p_quantity: Math.max(1, Math.min(99, Math.floor(quantity))), p_mode: 'add',
    });
    if (error) return { ok: false, error: friendly(error, 'Não foi possível adicionar ao cesto.') };
    revalidatePath(`/${slug}`, 'layout');
    return { ok: true, count: (data as Cart).count };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Erro inesperado.' };
  }
}

export async function setCartQuantity(slug: string, variantId: string, quantity: number): Promise<void> {
  if (!UUID_RE.test(variantId)) return;
  const store = await storeById(slug);
  const db = await serverClient();
  await db.rpc('cart_set_item', { p_store_id: store.id, p_variant_id: variantId, p_quantity: Math.max(0, Math.floor(quantity)), p_mode: 'set' });
  revalidatePath(`/${slug}`, 'layout');
}

export type QuoteInput = {
  country: string; postal_code: string; shipping_rate_id?: string | null;
  coupon_code?: string; gift_card_code?: string; email?: string;
};
export type Quote = {
  lines: { variant_id: string; name: string; options: Record<string, string>; quantity: number; total_cents: number; image: string | null }[];
  subtotal_cents: number; discount_cents: number; shipping_cents: number; tax_cents: number; total_cents: number;
  gift_card_cents: number; payable_cents: number;
  tax_mode: 'domestic' | 'oss' | 'export'; region: string;
  shipping_options: { id: string; name: string; price_cents: number; original_cents: number; min_days: number | null; max_days: number | null; is_pickup: boolean }[];
  shipping_rate: { id: string } | null;
  coupon: { code: string; valid: boolean; message: string; free_shipping: boolean } | null;
  auto_discount: { id: string; title: string; discount_cents: number; free_shipping: boolean } | null;
  gift_card: { code: string; valid: boolean; message: string; applied_cents: number; remaining_cents: number } | null;
  errors: string[];
};

export async function getQuote(slug: string, input: QuoteInput): Promise<Result<{ quote: Quote }>> {
  try {
    const store = await storeById(slug);
    const db = await serverClient();
    const { data, error } = await db.rpc('checkout_quote', {
      p_store_id: store.id, p_country: input.country, p_postal_code: input.postal_code,
      p_shipping_rate_id: input.shipping_rate_id && UUID_RE.test(input.shipping_rate_id) ? input.shipping_rate_id : null,
      p_coupon_code: input.coupon_code || null, p_email: input.email || null,
      p_gift_card_code: input.gift_card_code || null,
    });
    if (error) return { ok: false, error: friendly(error, 'Não foi possível calcular o total.') };
    return { ok: true, quote: data as Quote };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Erro inesperado.' };
  }
}

export type CheckoutPayload = {
  email: string; phone: string; nif?: string; customer_note?: string; newsletter?: boolean; accept_terms: boolean;
  shipping_address: Record<string, string>; billing_address?: Record<string, string> | null;
  shipping_rate_id?: string | null; coupon_code?: string; gift_card_code?: string; payment_method: string; mbway_phone?: string;
  utm?: Record<string, string>;
};

export async function placeOrder(slug: string, payload: CheckoutPayload): Promise<Result<{ redirect: string }>> {
  try {
    const store = await storeById(slug);
    const methods = await availablePaymentMethods(store.id);
    if (payload.payment_method && !methods.some((m) => m.method === payload.payment_method)) {
      return { ok: false, error: 'Escolha um método de pagamento disponível.' };
    }

    const db = await serverClient();
    const { data, error } = await db.rpc('checkout_place_order', {
      p_store_id: store.id, p_payload: { ...payload, policy_version: '2026-10' },
    });
    if (error) return { ok: false, error: friendly(error, 'Não foi possível concluir a encomenda.') };
    const order = data as { order_id: string; access_token: string; payment_id: string | null; payable_cents: number };
    // Cliente com conta: a encomenda fica logo em "A minha conta" (sem efeito para convidados).
    await db.rpc('customer_account_link', { p_store_id: store.id });

    const orderUrl = `${await storeUrl(slug)}/encomenda/${order.order_id}?t=${order.access_token}`;
    if (!order.payment_id) {
      // Encomenda coberta a 100% por cartão-oferta (já ficou paga na BD).
      after(() => sendOrderEmail(order.order_id, 'paid', orderUrl));
      after(() => issueInvoice(order.order_id));
      after(() => sendStaffOrderAlert(order.order_id));
      revalidatePath(`/${slug}`, 'layout');
      return { ok: true, redirect: `${orderUrl}&pago=1` };
    }
    const started = await startPayment(order.payment_id, orderUrl);
    revalidatePath(`/${slug}`, 'layout');
    // Mesmo com erro no fornecedor, a encomenda existe: a página permite tentar outro método.
    return { ok: true, redirect: started.redirectUrl ?? orderUrl };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Erro inesperado.' };
  }
}

export async function retryPayment(slug: string, orderId: string, token: string, method: string, mbwayPhone: string): Promise<Result<{ redirect: string }>> {
  if (!UUID_RE.test(orderId) || !UUID_RE.test(token)) return { ok: false, error: 'Link inválido.' };
  try {
    const store = await storeById(slug);
    const methods = await availablePaymentMethods(store.id);
    if (!methods.some((m) => m.method === method)) return { ok: false, error: 'Método indisponível.' };
    const db = publicClient()!;
    const { data, error } = await db.rpc('order_new_payment', { p_order_id: orderId, p_token: token, p_method: method, p_mbway_phone: mbwayPhone || null });
    if (error) return { ok: false, error: friendly(error, 'Não foi possível criar o pagamento.') };
    const orderUrl = `${await storeUrl(slug)}/encomenda/${orderId}?t=${token}`;
    const started = await startPayment(data as string, orderUrl);
    if (started.error) return { ok: false, error: started.error };
    return { ok: true, redirect: started.redirectUrl ?? orderUrl };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Erro inesperado.' };
  }
}

export async function simulatePayment(slug: string, orderId: string, token: string, paymentId: string): Promise<void> {
  if (![orderId, token, paymentId].every((v) => UUID_RE.test(v))) return;
  const db = publicClient()!;
  const { data } = await db.rpc('order_public', { p_order_id: orderId, p_token: token });
  if ((data as { payment?: { id: string } } | null)?.payment?.id !== paymentId) return;
  await sandboxPay(paymentId, `${await storeUrl(slug)}/encomenda/${orderId}?t=${token}`);
  revalidatePath(`/${slug}`, 'layout');
}

/** Prova do consentimento de cookies (RGPD, art. 7.º): uma linha por categoria e por escolha. */
export async function recordConsent(slug: string, choice: { analytics: boolean; marketing: boolean }, anonymousId: string): Promise<void> {
  if (!isSupabaseConfigured || !UUID_RE.test(anonymousId)) return;
  const store = await getStoreBySlug(slug);
  if (!store) return;
  const db = await serverClient();
  const { data } = await db.auth.getClaims();
  const userId = (data?.claims?.sub as string | undefined) ?? null;
  await db.from('consents').insert([
    { type: 'cookies_analytics', granted: choice.analytics },
    { type: 'cookies_marketing', granted: choice.marketing },
  ].map((c) => ({ ...c, store_id: store.id, user_id: userId, anonymous_id: anonymousId, policy_version: '2026-12', source: 'banner' })));
}

export type ReturnInput = { items: { order_item_id: string; quantity: number }[]; reason: string; note?: string };

/** Pedido de devolução (convidado ou cliente com conta), autorizado pelo link da encomenda. */
export async function requestReturn(slug: string, orderId: string, token: string, input: ReturnInput): Promise<Result> {
  if (!UUID_RE.test(orderId) || !UUID_RE.test(token)) return { ok: false, error: 'Link inválido.' };
  const store = await getStoreBySlug(slug);
  if (!store) return { ok: false, error: 'Loja não encontrada.' };
  // Ramos com bens perecíveis não aceitam devoluções por desistência (art. 17.º do DL 24/2014).
  if (storeTheme(store.settings).vertical.returns === 'perishable' && input.reason === 'desistencia') {
    return { ok: false, error: 'Bens perecíveis não podem ser devolvidos por desistência. Se houve um problema, escolha outro motivo.' };
  }
  const items = (input.items ?? []).filter((i) => UUID_RE.test(i.order_item_id) && i.quantity > 0)
    .map((i) => ({ order_item_id: i.order_item_id, quantity: Math.min(99, Math.floor(i.quantity)) }));
  const db = publicClient()!;
  const { data, error } = await db.rpc('return_request', {
    p_order_id: orderId, p_token: token, p_items: items, p_reason: input.reason, p_note: (input.note ?? '').slice(0, 1000),
  });
  if (error) return { ok: false, error: friendly(error, 'Não foi possível enviar o pedido.') };
  const orderUrl = `${await storeUrl(slug)}/encomenda/${orderId}?t=${token}`;
  after(() => sendReturnEmail(data as string, 'requested', orderUrl));
  revalidatePath(`/${slug}`, 'layout');
  return { ok: true };
}

/** "Avise-me quando houver stock". */
export async function subscribeStockAlert(slug: string, variantId: string, email: string): Promise<Result> {
  if (!isSupabaseConfigured) return { ok: false, error: 'Indisponível no modo demonstração.' };
  if (!UUID_RE.test(variantId)) return { ok: false, error: 'Produto inválido.' };
  const store = await getStoreBySlug(slug);
  if (!store) return { ok: false, error: 'Loja não encontrada.' };
  const { error } = await publicClient()!.rpc('stock_alert_subscribe', { p_store_id: store.id, p_variant_id: variantId, p_email: email });
  if (error) return { ok: false, error: friendly(error, 'Não foi possível registar o pedido.') };
  return { ok: true };
}

/** O checkout guarda o e-mail no cesto (lembrete se a compra não for concluída). */
export async function saveCartEmail(slug: string, email: string): Promise<void> {
  if (!isSupabaseConfigured || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return;
  const store = await getStoreBySlug(slug);
  if (!store) return;
  const db = await serverClient();
  await db.rpc('cart_set_email', { p_store_id: store.id, p_email: email });
}
