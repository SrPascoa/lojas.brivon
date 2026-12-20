import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(url && anonKey);

// Cliente público (chave anon): só lê o que o RLS permite a visitantes.
let client: SupabaseClient | null = null;
export function publicClient(): SupabaseClient | null {
  if (!isSupabaseConfigured) return null;
  client ??= createClient(url!, anonKey!, { auth: { persistSession: false } });
  return client;
}

// Caminho no bucket store-assets → URL público. URLs absolutos (seed) passam tal como estão.
export function assetUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (path.startsWith('blob:')) return path;
  if (/^https?:\/\//.test(path)) return path;
  return `${url}/storage/v1/object/public/store-assets/${path}`;
}
