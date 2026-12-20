import { redirect } from 'next/navigation';
import { cache } from 'react';
import { isSupabaseConfigured } from './supabase';
import { adminClient, serverClient } from './supabase-server';

/** `link`: convite para copiar e enviar quando o e-mail não pode ser enviado (ver findOrInviteUser). */
export type ActionState = { error?: string; ok?: string; email?: string; link?: string };

// getUser() valida o token no Supabase Auth (getSession() só lê o cookie).
export const getUser = cache(async () => {
  if (!isSupabaseConfigured) return null;
  const db = await serverClient();
  const { data } = await db.auth.getUser();
  return data.user;
});

export async function requireUser(next = '/painel') {
  const user = await getUser();
  if (!user) redirect(`/entrar?next=${encodeURIComponent(next)}`);
  return user;
}

// O RLS só mostra linhas de platform_admins a quem é admin.
export const isPlatformAdmin = cache(async (): Promise<boolean> => {
  if (!(await getUser())) return false;
  const db = await serverClient();
  const { data } = await db.from('platform_admins').select('id').limit(1);
  return (data?.length ?? 0) > 0;
});

// Só caminhos internos (evita redirecionamentos para sites externos).
export function safeNext(next: unknown, fallback = '/painel'): string {
  return typeof next === 'string' && /^\/(?![/\\])/.test(next) ? next : fallback;
}

export function siteUrl(): string {
  return (process.env.SITE_URL ?? 'http://localhost:3000').replace(/\/$/, '');
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Encontra a conta pelo e-mail ou cria-a com um convite (o convidado define a palavra-passe).
// O e-mail gratuito da Supabase não garante entrega fora da equipa do projeto Supabase, por isso:
//  - com SMTP próprio configurado na Supabase (AUTH_SMTP=true), o convite segue por e-mail;
//  - sem SMTP, a conta é criada e devolve-se o link de convite para enviar por outra via.
export async function findOrInviteUser(email: string): Promise<{ userId: string; invited: boolean; link?: string } | { error: string }> {
  const admin = adminClient();
  const { data: existing } = await admin.rpc('find_user_id_by_email', { p_email: email });
  if (existing) return { userId: existing as string, invited: false };

  const redirectTo = `${siteUrl()}/auth/aceitar`; // template padrão: sessão no fragmento do URL
  if (process.env.AUTH_SMTP === 'true') {
    const { data, error } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo });
    if (!error && data.user) return { userId: data.user.id, invited: true };
    console.warn(`[convite] e-mail para ${email} falhou (${error?.message}); a gerar link para enviar manualmente.`);
  }
  const { data: gen, error } = await admin.auth.admin.generateLink({ type: 'invite', email, options: { redirectTo } });
  if (error || !gen.user) return { error: `Não foi possível criar o convite: ${error?.message ?? 'erro desconhecido'}` };
  return { userId: gen.user.id, invited: true, link: gen.properties.action_link };
}

export const ROLE_LABELS: Record<string, string> = {
  owner: 'Owner (CEO)',
  admin: 'Administrador',
  orders_manager: 'Gestor de encomendas',
  catalog_manager: 'Gestor de catálogo',
  support: 'Suporte Brivon (só leitura)',
};

export function platformHost(): string {
  return (process.env.PLATFORM_HOSTS ?? 'loja.brivon.pt').split(',')[0].trim();
}
