import 'server-only';
import { headers } from 'next/headers';
import { isSupabaseConfigured } from './supabase';
import { adminClient } from './supabase-server';

// Limite de pedidos por janela fixa (tabela private.rate_limits, migration 0019).
// No Netlify, x-nf-client-connection-ip é definido pela edge e não pode ser falsificado pelo cliente.

export async function clientIp(): Promise<string> {
  const h = await headers();
  const raw = h.get('x-nf-client-connection-ip')
    ?? h.get('x-forwarded-for')?.split(',')[0]
    ?? h.get('x-real-ip')
    ?? 'local';
  return raw.trim().slice(0, 64) || 'local';
}

/** Devolve true se o pedido está dentro do limite; false se excedeu `max` em `windowSeconds`. */
export async function rateLimit(key: string, max: number, windowSeconds: number): Promise<boolean> {
  if (!isSupabaseConfigured) return true;
  const { data, error } = await adminClient().rpc('rate_limit_hit', {
    p_key: key, p_max: max, p_window_seconds: windowSeconds,
  });
  if (error) {
    console.error('[rate-limit]', error.message);
    return true;
  }
  return Boolean(data);
}

export const TOO_MANY_REQUESTS = 'Demasiados pedidos seguidos. Aguarde alguns minutos e tente novamente.';
