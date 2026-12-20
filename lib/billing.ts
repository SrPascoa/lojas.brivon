import 'server-only';
import Stripe from 'stripe';
import { siteUrl } from './auth';
import { adminClient } from './supabase-server';

// Cobrança das mensalidades Brivon às empresas, com a conta Stripe da PRÓPRIA Brivon
// (não confundir com lib/payments/stripe.ts, que usa a conta de cada loja para cobrar aos clientes).
//   BRIVON_STRIPE_SECRET_KEY      sk_live_… / sk_test_…
//   BRIVON_STRIPE_WEBHOOK_SECRET  whsec_… do webhook /api/webhooks/brivon
//   BRIVON_STRIPE_TAX_RATE_ID     opcional: taxa de IVA fixa (txr_…). Sem ela usa-se o Stripe Tax, como na app Brivon.
// A conta é a mesma da app Brivon: os objetos daqui levam metadata app=lojas-online para os dois lados se distinguirem.
// Os produtos e preços dos planos são criados sozinhos na Stripe na primeira subscrição.

const APP = 'lojas-online';

export const billingConfigured = () => Boolean(process.env.BRIVON_STRIPE_SECRET_KEY);

let client: Stripe | null = null;
function stripe(): Stripe {
  const key = process.env.BRIVON_STRIPE_SECRET_KEY;
  if (!key) throw new Error('Cobrança Brivon por configurar (BRIVON_STRIPE_SECRET_KEY).');
  client ??= new Stripe(key, { appInfo: { name: 'Brivon Planos' } });
  return client;
}

type PlanRow = { code: string; name: string; monthly_cents: number; stripe_product_id: string | null; stripe_price_id: string | null; stripe_price_cents: number | null };

/** Preço mensal do plano na Stripe; se a mensalidade mudou na BD, cria um preço novo (os antigos continuam válidos). */
async function ensurePrice(planCode: string): Promise<string> {
  const admin = adminClient();
  const { data } = await admin.from('platform_plans')
    .select('code, name, monthly_cents, stripe_product_id, stripe_price_id, stripe_price_cents')
    .eq('code', planCode).is('deleted_at', null).single();
  const plan = data as PlanRow | null;
  if (!plan) throw new Error('Plano desconhecido.');
  if (plan.stripe_price_id && plan.stripe_price_cents === plan.monthly_cents) return plan.stripe_price_id;

  const s = stripe();
  const productId = plan.stripe_product_id
    ?? (await s.products.create({ name: `Lojas Brivon ${plan.name}`, tax_code: 'txcd_10103001', metadata: { app: APP, plan_code: plan.code } }, { idempotencyKey: `brivon-product-${plan.code}` })).id;
  const price = await s.prices.create({
    product: productId, currency: 'eur', unit_amount: plan.monthly_cents, recurring: { interval: 'month' },
    tax_behavior: 'exclusive', metadata: { app: APP, plan_code: plan.code },
  }, { idempotencyKey: `brivon-price-${plan.code}-${plan.monthly_cents}` });
  await admin.from('platform_plans')
    .update({ stripe_product_id: productId, stripe_price_id: price.id, stripe_price_cents: plan.monthly_cents }).eq('code', plan.code);
  return price.id;
}

async function planForPrice(price: Stripe.Price): Promise<string | null> {
  if (price.metadata?.plan_code) return price.metadata.plan_code;
  const { data } = await adminClient().from('platform_plans').select('code').eq('stripe_price_id', price.id).maybeSingle();
  return data?.code ?? null;
}

type SubRow = {
  stripe_customer_id: string | null; stripe_subscription_id: string | null; stripe_status: string | null;
  payment_method: 'stripe' | 'transfer'; paid_until: string | null;
};

async function subscriptionRow(storeId: string): Promise<SubRow | null> {
  const { data } = await adminClient().from('platform_subscriptions')
    .select('stripe_customer_id, stripe_subscription_id, stripe_status, payment_method, paid_until').eq('store_id', storeId).maybeSingle();
  return data as SubRow | null;
}

/** NIF da empresa no cliente Stripe (durante a experiência o total é 0 € e a Stripe não o pede). Nunca impede a venda. */
async function syncTaxId(customerId: string, nif: string | null): Promise<void> {
  if (!nif || !/^\d{9}$/.test(nif)) return;
  const value = `PT${nif}`;
  try {
    const existing = await stripe().customers.listTaxIds(customerId, { limit: 10 });
    if (existing.data.some((t) => t.value === value)) return;
    await stripe().customers.createTaxId(customerId, { type: 'eu_vat', value });
    // Só depois de o novo existir se retira um NIF português desatualizado.
    for (const old of existing.data) if (old.value.startsWith('PT')) await stripe().customers.deleteTaxId(customerId, old.id);
  } catch (err) {
    console.error('[planos] NIF não sincronizado:', err instanceof Error ? err.message : err);
  }
}

async function ensureCustomer(storeId: string, email: string): Promise<string> {
  const row = await subscriptionRow(storeId);
  const { data: store } = await adminClient().from('stores').select('name, legal_name, nif').eq('id', storeId).single();
  if (row?.stripe_customer_id) {
    await syncTaxId(row.stripe_customer_id, store?.nif ?? null);
    return row.stripe_customer_id;
  }
  const customer = await stripe().customers.create({
    email, name: store?.legal_name || store?.name, preferred_locales: ['pt-PT', 'pt'], metadata: { app: APP, store_id: storeId },
  }, { idempotencyKey: `brivon-customer-${storeId}` });
  await adminClient().from('platform_subscriptions').upsert({ store_id: storeId, stripe_customer_id: customer.id }, { onConflict: 'store_id' });
  await syncTaxId(customer.id, store?.nif ?? null);
  return customer.id;
}

const panelUrl = (storeId: string, q = '') => `${siteUrl()}/painel/${storeId}/plano${q}`;

/** Há uma subscrição Stripe viva (não cancelada) para a loja? */
export async function liveSubscriptionId(storeId: string): Promise<string | null> {
  const row = await subscriptionRow(storeId);
  if (!row?.stripe_subscription_id) return null;
  return ['canceled', 'incomplete_expired'].includes(row.stripe_status ?? '') ? null : row.stripe_subscription_id;
}

/**
 * Página de pagamento da Stripe para subscrever um plano. Os dias de experiência que faltam
 * mantêm-se: a primeira cobrança só acontece quando a experiência termina.
 */
export async function startCheckout(storeId: string, planCode: string, email: string): Promise<string> {
  const [price, customer] = await Promise.all([ensurePrice(planCode), ensureCustomer(storeId, email)]);
  const { data: store } = await adminClient().from('stores').select('billing_status, trial_ends_at').eq('id', storeId).single();
  const trialEnd = store?.billing_status === 'trial' && store.trial_ends_at ? Math.floor(new Date(store.trial_ends_at).getTime() / 1000) : 0;
  const taxRate = process.env.BRIVON_STRIPE_TAX_RATE_ID;

  const session = await stripe().checkout.sessions.create({
    mode: 'subscription',
    customer,
    client_reference_id: storeId,
    locale: 'pt',
    line_items: [{ price, quantity: 1, ...(taxRate ? { tax_rates: [taxRate] } : {}) }],
    ...(taxRate ? {} : { automatic_tax: { enabled: true } }),
    billing_address_collection: 'required',
    customer_update: { name: 'auto', address: 'auto' },
    tax_id_collection: { enabled: true, required: 'if_supported' }, // NIF na fatura
    subscription_data: {
      metadata: { app: APP, store_id: storeId, plan_code: planCode },
      // A Stripe só aceita o fim da experiência com pelo menos 48 h de antecedência.
      ...(trialEnd > Date.now() / 1000 + 49 * 3600 ? { trial_end: trialEnd } : {}),
    },
    metadata: { app: APP, store_id: storeId, plan_code: planCode },
    success_url: panelUrl(storeId, '?subscrito=1'),
    cancel_url: panelUrl(storeId),
  });
  if (!session.url) throw new Error('A Stripe não devolveu o link de pagamento.');
  return session.url;
}

/** Troca de plano numa subscrição ativa: subir é imediato (proporcional); descer vale já e o crédito fica para a fatura seguinte. */
export async function changeSubscriptionPlan(storeId: string, planCode: string): Promise<void> {
  const subId = await liveSubscriptionId(storeId);
  if (!subId) throw new Error('Sem subscrição ativa.');
  const s = stripe();
  const [price, sub] = await Promise.all([ensurePrice(planCode), s.subscriptions.retrieve(subId)]);
  const item = sub.items.data[0];
  const updated = await s.subscriptions.update(subId, {
    items: [{ id: item.id, price }],
    proration_behavior: 'create_prorations',
    cancel_at_period_end: false,
    metadata: { ...sub.metadata, store_id: storeId, plan_code: planCode },
  });
  await syncSubscription(updated);
}

/** Portal da Stripe: cartão / débito direto, faturas, NIF e cancelamento. */
export async function portalUrl(storeId: string): Promise<string> {
  const row = await subscriptionRow(storeId);
  if (!row?.stripe_customer_id) throw new Error('Ainda não há dados de pagamento.');
  const session = await stripe().billingPortal.sessions.create({ customer: row.stripe_customer_id, return_url: panelUrl(storeId), locale: 'pt' });
  return session.url;
}

const STATUS: Partial<Record<Stripe.Subscription.Status, 'trial' | 'active' | 'past_due' | 'cancelled'>> = {
  trialing: 'trial',
  active: 'active',
  past_due: 'past_due',
  unpaid: 'cancelled',   // a Stripe desistiu de cobrar: a loja fecha até regularizar
  canceled: 'cancelled',
  paused: 'cancelled',
};

/**
 * Copia o estado da subscrição Stripe para a loja (plano, estado e fim da experiência). Idempotente.
 * Devolve false se a subscrição não é de nenhuma loja (a app Brivon usa a mesma conta Stripe).
 */
export async function syncSubscription(sub: Stripe.Subscription): Promise<boolean> {
  const admin = adminClient();
  const customerId = typeof sub.customer === 'string' ? sub.customer : sub.customer.id;
  let storeId = sub.metadata?.store_id;
  if (!storeId) {
    const { data, error } = await admin.from('platform_subscriptions').select('store_id').eq('stripe_customer_id', customerId).maybeSingle();
    if (error) throw new Error(error.message);
    storeId = data?.store_id;
  }
  if (!storeId) return false;

  // Uma subscrição antiga já cancelada não pode sobrepor-se à atual da mesma loja.
  const current = await subscriptionRow(storeId);
  if (current?.stripe_subscription_id && current.stripe_subscription_id !== sub.id && sub.status === 'canceled'
      && !['canceled', 'incomplete_expired'].includes(current.stripe_status ?? '')) return true;

  const item = sub.items.data[0];
  await admin.from('platform_subscriptions').upsert({
    store_id: storeId,
    stripe_customer_id: customerId,
    stripe_subscription_id: sub.id,
    stripe_status: sub.status,
    current_period_end: item?.current_period_end ? new Date(item.current_period_end * 1000).toISOString() : null,
    cancel_at_period_end: sub.cancel_at_period_end,
  }, { onConflict: 'store_id' });

  const billing = STATUS[sub.status];
  if (!billing) return true; // incomplete / incomplete_expired: o checkout não chegou a ser pago, nada muda na loja
  // O fim de uma subscrição Stripe antiga não fecha uma loja que entretanto pagou o ano por transferência.
  if (billing === 'cancelled' && current?.payment_method === 'transfer' && current.paid_until && new Date(current.paid_until) > new Date()) return true;
  if (billing !== 'cancelled') {
    // Paga pela Stripe: deixa de contar o período por transferência, e um pedido ainda por pagar fica sem efeito.
    await admin.from('platform_subscriptions')
      .update({ payment_method: 'stripe', paid_until: null, grace_until: null, renewal_notice_days: null }).eq('store_id', storeId);
    await admin.from('platform_transfers').update({ status: 'cancelled' })
      .eq('store_id', storeId).eq('status', 'pending').is('proof_path', null);
  }
  const planCode = item ? await planForPrice(item.price) : null;
  await admin.from('stores').update({
    billing_status: billing,
    ...(planCode ? { plan_code: planCode } : {}),
    ...(billing === 'trial' && sub.trial_end ? { trial_ends_at: new Date(sub.trial_end * 1000).toISOString() } : {}),
    // Planos pagos pela Stripe seguem o preço de tabela.
    custom_monthly_cents: null,
    custom_commission_bp: null,
  }).eq('id', storeId);
  return true;
}

export async function retrieveSubscription(id: string): Promise<Stripe.Subscription> {
  return stripe().subscriptions.retrieve(id);
}

export async function verifyBillingEvent(body: string, signature: string): Promise<Stripe.Event> {
  const secret = process.env.BRIVON_STRIPE_WEBHOOK_SECRET;
  if (!secret) throw new Error('BRIVON_STRIPE_WEBHOOK_SECRET por configurar.');
  return stripe().webhooks.constructEventAsync(body, signature, secret);
}
