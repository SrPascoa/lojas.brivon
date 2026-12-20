import 'server-only';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { isPlatformAdmin, requireUser } from './auth';
import { ANNUAL_PAID_MONTHS, listPlans, type Plan } from './plans';
import { serverClient } from './supabase-server';
import type { StoreSettings } from './verticals';

// Developer Console da Brivon (/developer): acesso, empresas com o plano contratado e métricas de negócio.

/** Todas as páginas da consola começam por aqui (o layout não volta a correr ao navegar). Para os outros, não existe. */
export async function requireConsole() {
  const user = await requireUser('/developer');
  if (!(await isPlatformAdmin())) notFound();
  return { user, db: await serverClient() };
}

export type StoreState = 'trial' | 'paying' | 'past_due' | 'grace' | 'trial_ended' | 'cancelled';
export type PayMethod = 'stripe' | 'transfer' | 'direct';

export const STATE: Record<StoreState, { label: string; tone: string }> = {
  paying: { label: 'Pagante', tone: 'bg-emerald-soft text-emerald' },
  trial: { label: 'Em experiência', tone: 'bg-sky-50 text-sky-700' },
  past_due: { label: 'Pagamento em atraso', tone: 'bg-red-50 text-red-700' },
  grace: { label: 'À espera de transferência', tone: 'bg-amber-soft text-amber' },
  trial_ended: { label: 'Experiência terminada', tone: 'bg-elevated text-muted' },
  cancelled: { label: 'Cancelada', tone: 'bg-elevated text-muted' },
};

export const METHOD: Record<PayMethod, string> = {
  stripe: 'Stripe (mensal)', transfer: 'Transferência (anual)', direct: 'Acordo direto',
};

type StoreRow = {
  id: string; name: string; slug: string; status: 'draft' | 'active' | 'suspended'; settings: StoreSettings & { demo_ramo?: boolean };
  nif: string | null; email: string | null; plan_code: string; billing_status: 'trial' | 'active' | 'past_due' | 'cancelled';
  trial_ends_at: string | null; custom_monthly_cents: number | null; created_at: string;
};
type SubscriptionRow = {
  store_id: string; stripe_subscription_id: string | null; stripe_status: string | null; current_period_end: string | null;
  cancel_at_period_end: boolean; payment_method: 'stripe' | 'transfer'; paid_until: string | null; grace_until: string | null;
};
type StatsRow = {
  store_id: string; internal: boolean; owner_email: string | null; products: number; members: number;
  orders_30d: number; sales_30d_cents: number; prev_sales_30d_cents: number; last_order_at: string | null;
};

export type Company = StoreRow & {
  sub: SubscriptionRow | null;
  stats: StatsRow | null;
  internal: boolean;
  planName: string;
  state: StoreState;
  /** Como paga (ou vai pagar, se já subscreveu durante a experiência). null = ainda não contratou nada. */
  method: PayMethod | null;
  /** Valor mensal do plano contratado, sem IVA (o anual conta 10/12). */
  monthly_cents: number;
  /** Fim da experiência, próxima cobrança ou fim do ano pago. */
  next_at: string | null;
};

const future = (iso: string | null | undefined) => Boolean(iso && new Date(iso).getTime() > Date.now());
// O mesmo critério que private.store_has_live_stripe na base de dados.
const LIVE_STRIPE = ['active', 'trialing', 'past_due', 'unpaid', 'paused'];

/** Estado comercial da loja, com as mesmas regras de private.store_is_open. */
function contract(s: StoreRow, sub: SubscriptionRow | null): { state: StoreState; method: PayMethod | null } {
  const live = Boolean(sub?.stripe_subscription_id && LIVE_STRIPE.includes(sub.stripe_status ?? ''));
  const closed = (state: 'trial_ended' | 'cancelled') => ({ state: future(sub?.grace_until) ? 'grace' as const : state, method: null });
  if (s.billing_status === 'trial') {
    return !s.trial_ends_at || future(s.trial_ends_at) ? { state: 'trial', method: live ? 'stripe' : null } : closed('trial_ended');
  }
  if (s.billing_status === 'cancelled' || (sub?.paid_until && !future(sub.paid_until))) return closed('cancelled');
  return {
    state: s.billing_status === 'past_due' ? 'past_due' : 'paying',
    method: live ? 'stripe' : sub?.paid_until ? 'transfer' : 'direct',
  };
}

/** Todas as empresas, com plano, estado e números. `statsReady` = a migração da consola já está aplicada. */
export const listCompanies = cache(async (): Promise<{ companies: Company[]; plans: Plan[]; statsReady: boolean }> => {
  const { db } = await requireConsole();
  const [stores, subs, stats, plans] = await Promise.all([
    db.from('stores')
      .select('id, name, slug, status, settings, nif, email, plan_code, billing_status, trial_ends_at, custom_monthly_cents, created_at')
      .is('deleted_at', null).order('created_at', { ascending: false }),
    db.from('platform_subscriptions')
      .select('store_id, stripe_subscription_id, stripe_status, current_period_end, cancel_at_period_end, payment_method, paid_until, grace_until')
      .is('deleted_at', null),
    db.rpc('platform_store_stats'),
    listPlans(),
  ]);
  // Sem estes dados as métricas sairiam a zero como se fosse verdade: mais vale a página de erro.
  if (stores.error || subs.error) throw new Error(`Consola: ${(stores.error ?? subs.error)!.message}`);

  const subOf = new Map((subs.data as SubscriptionRow[]).map((s) => [s.store_id, s]));
  const statsOf = new Map(((stats.data ?? []) as StatsRow[]).map((s) => [s.store_id, s]));
  const planOf = new Map(plans.map((p) => [p.code, p]));
  const companies = (stores.data as StoreRow[]).map((s): Company => {
    const sub = subOf.get(s.id) ?? null;
    const st = statsOf.get(s.id) ?? null;
    const { state, method } = contract(s, sub);
    const monthly = s.custom_monthly_cents ?? planOf.get(s.plan_code)?.monthly_cents ?? 0;
    const unchosen = (state === 'trial' || state === 'trial_ended') && !method;
    return {
      ...s, sub, stats: st, state, method,
      internal: st?.internal ?? s.settings?.demo_ramo === true,
      planName: unchosen ? 'Sem plano' : (planOf.get(s.plan_code)?.name ?? s.plan_code),
      monthly_cents: unchosen ? 0 : method === 'transfer' ? Math.round((monthly * ANNUAL_PAID_MONTHS) / 12) : monthly,
      next_at: state === 'trial' ? s.trial_ends_at : state === 'grace' ? sub!.grace_until
        : method === 'stripe' ? sub!.current_period_end : method === 'transfer' ? sub!.paid_until : null,
    };
  });
  return { companies, plans, statsReady: !stats.error };
});

const paysNow = (c: Company) => c.state === 'paying' || c.state === 'past_due';
const monthKey = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit' }).format(d);
export const currentMonth = () => monthKey(new Date());

/** Métricas de negócio, sem as lojas internas (demonstração e teste). */
export function businessMetrics(all: Company[]) {
  const companies = all.filter((c) => !c.internal);
  const paying = companies.filter(paysNow);
  const sum = (list: Company[]) => list.reduce((total, c) => total + c.monthly_cents, 0);
  const days = (iso: string) => Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000));

  // Registos dos últimos 6 meses e quantos desses pagam hoje.
  const [y, m] = currentMonth().split('-').map(Number);
  const cohorts = Array.from({ length: 6 }, (_, i) => {
    const key = new Date(Date.UTC(y, m - 6 + i, 1)).toISOString().slice(0, 7);
    const list = companies.filter((c) => monthKey(new Date(c.created_at)) === key);
    return { month: key, signups: list.length, paying: list.filter(paysNow).length };
  });
  const finished = companies.filter((c) => c.state !== 'trial').length;

  return {
    companies, paying, cohorts,
    internal: all.length - companies.length,
    mrr: sum(paying),
    byMethod: (Object.keys(METHOD) as PayMethod[]).map((method) => {
      const list = paying.filter((c) => c.method === method);
      return { method, count: list.length, cents: sum(list) };
    }),
    byState: (Object.keys(STATE) as StoreState[]).map((state) => ({ state, count: companies.filter((c) => c.state === state).length })),
    /** Das empresas cuja experiência já acabou (ou que já contrataram), quantas pagam hoje. */
    conversion: finished ? paying.length / finished : null,
    newThisMonth: cohorts[5].signups,
    sales30d: companies.reduce((total, c) => total + (c.stats?.sales_30d_cents ?? 0), 0),
    endingTrials: companies
      .filter((c) => c.state === 'trial' && c.method === null && c.trial_ends_at && days(c.trial_ends_at) <= 14)
      .map((c) => ({ company: c, days: days(c.trial_ends_at!) })).sort((a, b) => a.days - b.days),
    renewals: companies
      .filter((c) => c.method === 'transfer' && c.next_at && days(c.next_at) <= 60)
      .map((c) => ({ company: c, days: days(c.next_at!) })).sort((a, b) => a.days - b.days),
  };
}
