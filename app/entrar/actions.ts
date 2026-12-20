'use server';

import { redirect } from 'next/navigation';
import { EMAIL_RE, safeNext, siteUrl, type ActionState } from '@/lib/auth';
import { clientIp, rateLimit, TOO_MANY_REQUESTS } from '@/lib/rate-limit';
import { serverClient } from '@/lib/supabase-server';

export async function signIn(_prev: ActionState, form: FormData): Promise<ActionState> {
  const email = String(form.get('email') ?? '').trim().toLowerCase();
  const password = String(form.get('password') ?? '');
  if (!EMAIL_RE.test(email) || !password) return { error: 'Indique o e-mail e a palavra-passe.', email };
  const ip = await clientIp();
  if (!(await rateLimit(`painel:in:ip:${ip}`, 30, 600)) || !(await rateLimit(`painel:in:${ip}:${email}`, 10, 600))) {
    return { error: TOO_MANY_REQUESTS, email };
  }

  const db = await serverClient();
  const { error } = await db.auth.signInWithPassword({ email, password });
  // Mensagem genérica: não revela se a conta existe.
  if (error) return { error: 'E-mail ou palavra-passe incorretos.', email };
  redirect(safeNext(form.get('next')));
}

export async function requestPasswordReset(_prev: ActionState, form: FormData): Promise<ActionState> {
  const email = String(form.get('email') ?? '').trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return { error: 'Indique um e-mail válido.' };
  const ip = await clientIp();
  if (!(await rateLimit(`painel:reset:ip:${ip}`, 6, 3600))) return { error: TOO_MANY_REQUESTS, email };
  const generic = { ok: 'Se existir uma conta com este e-mail, enviámos um link para definir uma nova palavra-passe.' };
  if (!(await rateLimit(`painel:reset:email:${email}`, 2, 900))) return generic;

  const db = await serverClient();
  await db.auth.resetPasswordForEmail(email, { redirectTo: `${siteUrl()}/auth/confirm?next=/nova-palavra-passe` });
  return generic;
}

export async function setNewPassword(_prev: ActionState, form: FormData): Promise<ActionState> {
  const password = String(form.get('password') ?? '');
  if (password.length < 8) return { error: 'A palavra-passe tem de ter pelo menos 8 caracteres.' };
  if (password !== form.get('confirm')) return { error: 'As palavras-passe não coincidem.' };

  const db = await serverClient();
  const { data } = await db.auth.getUser();
  if (!data.user) return { error: 'O link expirou. Peça um novo e-mail.' };
  const { error } = await db.auth.updateUser({ password });
  if (error) return { error: error.message };
  redirect('/painel');
}

export async function signOut() {
  const db = await serverClient();
  await db.auth.signOut();
  redirect('/entrar');
}
