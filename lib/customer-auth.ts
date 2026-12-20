import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';
import { siteUrl } from './auth';
import { adminClient, serverClient } from './supabase-server';
import { getStoreBySlug, storeBase } from './stores';
import { isSupabaseConfigured } from './supabase';
import { STORE_BASE_HEADER } from './tenant';

// Contas de cliente das lojas (e-mail + palavra-passe ou Google). Ver migration 0013.

export type Customer = { id: string; email: string; first_name: string | null; last_name: string | null; phone: string | null; nif: string | null };

/** Utilizador com conta (não anónimo) e ficha de cliente nesta loja; null para visitantes. */
export const currentCustomer = cache(async (storeId: string) => {
  const db = await serverClient();
  const { data } = await db.auth.getUser();
  if (!data.user || data.user.is_anonymous) return null;
  const { data: customerId } = await db.rpc('customer_account_link', { p_store_id: storeId });
  const { data: customer } = customerId
    ? await db.from('customers').select('id, email, first_name, last_name, phone, nif').eq('id', customerId).maybeSingle()
    : { data: null };
  return { db, user: data.user, customer: customer as Customer | null };
});

/** Páginas da área de cliente: loja + sessão com conta, ou vai para "Entrar". */
export async function requireCustomer(slug: string, next?: string) {
  const store = await getStoreBySlug(slug);
  if (!store) notFound();
  const base = await storeBase(store.slug);
  if (!isSupabaseConfigured) redirect(`${base}/conta/entrar`);
  const me = await currentCustomer(store.id);
  if (!me) redirect(`${base}/conta/entrar${next ? `?next=${encodeURIComponent(`${base}${next}`)}` : ''}`);
  return { store, base, ...me };
}

export function displayName(me: { user: { email?: string; user_metadata?: Record<string, unknown> }; customer: Customer | null }): string {
  const meta = me.user.user_metadata ?? {};
  return String(me.customer?.first_name || meta.first_name || meta.given_name || me.user.email?.split('@')[0] || '');
}

/**
 * URL da loja para links enviados por e-mail. Nunca usa o Host do pedido sem o confirmar:
 * domínio próprio só se o proxy o validou na BD; caso contrário SITE_URL/<slug>.
 */
export async function trustedStoreUrl(slug: string): Promise<string> {
  const h = await headers();
  if (h.get(STORE_BASE_HEADER) === '' && h.get('host')) return `https://${h.get('host')}`;
  return `${siteUrl()}/${slug}`;
}

/** Origem do pedido atual + prefixo da loja (para o regresso do Google, que tem de voltar ao mesmo domínio). */
export async function requestStoreUrl(slug: string): Promise<string> {
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3000';
  const proto = h.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https');
  return `${proto}://${host}${h.get(STORE_BASE_HEADER) ?? `/${slug}`}`;
}

/** Destino depois de entrar: só caminhos desta loja. */
export function safeStoreNext(next: unknown, base: string): string {
  const fallback = `${base}/conta`;
  if (typeof next !== 'string' || !/^\/(?![/\\])/.test(next)) return fallback;
  return base && !next.startsWith(`${base}/`) && next !== base ? fallback : next;
}

/** Sessão anónima atual (o cesto de quem ainda não entrou), lida ANTES de entrar na conta. */
export async function anonymousId(db: SupabaseClient): Promise<string | null> {
  const { data } = await db.auth.getUser();
  return data.user?.is_anonymous ? data.user.id : null;
}

/**
 * Depois de entrar (com o mesmo cliente que criou a sessão): o cesto anónimo passa para a conta
 * e a ficha de cliente é ligada (traz as encomendas de convidado com o mesmo e-mail confirmado).
 */
export async function afterSignIn(db: SupabaseClient, storeId: string, previousAnonymous: string | null) {
  const { data } = await db.auth.getUser();
  if (!data.user || data.user.is_anonymous) return;
  if (previousAnonymous && previousAnonymous !== data.user.id) {
    const { error } = await adminClient().rpc('cart_adopt', { p_from_user: previousAnonymous, p_to_user: data.user.id });
    if (error) console.error('[conta] cart_adopt:', error.message);
  }
  await db.rpc('customer_account_link', { p_store_id: storeId });
}

/** O login com Google está ativo na Supabase? (Authentication → Sign In / Providers → Google) */
export async function googleEnabled(): Promise<boolean> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return false;
  try {
    const res = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key }, next: { revalidate: 300 } });
    return res.ok && Boolean((await res.json())?.external?.google);
  } catch {
    return false;
  }
}

/** Sem SMTP/Resend, em desenvolvimento mostra-se o link de confirmação no ecrã (nunca em produção). */
export const showDevLinks = () => process.env.NODE_ENV !== 'production';

/** Produtos na lista de desejos do cliente (vazio para visitantes). */
export const myWishlist = cache(async (storeId: string): Promise<string[]> => {
  const db = await serverClient();
  const { data: claims } = await db.auth.getClaims();
  if (!claims?.claims || claims.claims.is_anonymous) return [];
  const me = await currentCustomer(storeId);
  if (!me?.customer) return [];
  const { data } = await me.db.from('wishlists').select('product_id').eq('customer_id', me.customer.id).is('deleted_at', null)
    .order('created_at', { ascending: false });
  return (data ?? []).map((w) => w.product_id as string);
});
