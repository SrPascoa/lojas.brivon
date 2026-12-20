import { createServerClient } from '@supabase/ssr';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

// Cliente com a sessão do utilizador (cookies). Tudo o que faz passa pelo RLS.
export async function serverClient(): Promise<SupabaseClient> {
  const cookieStore = await cookies();
  return createServerClient(url, anonKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Chamado durante o render de um Server Component: o proxy já renovou a sessão.
        }
      },
    },
  });
}

// Cliente de serviço (ignora RLS). Usar SÓ depois de verificar permissões, e só para
// o que a API pública não permite: convidar contas e procurá-las por e-mail.
export function adminClient(): SupabaseClient {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) throw new Error('SUPABASE_SERVICE_ROLE_KEY não está definida');
  return createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
}
