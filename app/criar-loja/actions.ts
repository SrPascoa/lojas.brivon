'use server';

import { EMAIL_RE, siteUrl, type ActionState } from '@/lib/auth';
import { showDevLinks } from '@/lib/customer-auth';
import { sendPlatformEmail } from '@/lib/notify';
import { TRIAL_DAYS } from '@/lib/plans';
import { clientIp, rateLimit, TOO_MANY_REQUESTS } from '@/lib/rate-limit';
import { adminClient } from '@/lib/supabase-server';

// Registo de uma empresa: cria a conta (por confirmar) e envia o link de confirmação.
// A loja só é criada depois, já com sessão e e-mail confirmado (/painel/nova-loja), para que
// contas falsas não ocupem links de lojas.
export async function signUpCompany(_prev: ActionState, form: FormData): Promise<ActionState> {
  const email = String(form.get('email') ?? '').trim().toLowerCase();
  const password = String(form.get('password') ?? '');
  const storeName = String(form.get('store_name') ?? '').trim().slice(0, 120);
  if (!storeName) return { error: 'Indique o nome da loja ou da empresa.', email };
  if (!EMAIL_RE.test(email)) return { error: 'Indique um e-mail válido.', email };
  if (password.length < 8) return { error: 'A palavra-passe tem de ter pelo menos 8 caracteres.', email };

  const ip = await clientIp();
  if (!(await rateLimit(`empresa:up:ip:${ip}`, 5, 3600)) || !(await rateLimit(`empresa:up:email:${email}`, 3, 900))) {
    return { error: TOO_MANY_REQUESTS, email };
  }
  const canEmail = Boolean(process.env.RESEND_API_KEY && process.env.RESEND_FROM);
  if (!canEmail && !showDevLinks()) {
    return { error: 'O registo está temporariamente indisponível. Tente mais tarde.', email };
  }

  const { data, error } = await adminClient().auth.admin.generateLink({
    type: 'signup', email, password, options: { data: { pending_store: { name: storeName } } },
  });
  if (error) {
    if (error.code === 'email_exists' || /already/i.test(error.message)) {
      return { error: 'Já existe uma conta com este e-mail. Entre na área de empresas e crie a loja a partir do painel.', email };
    }
    if (error.code === 'weak_password') return { error: 'Escolha uma palavra-passe mais forte.', email };
    console.error('[registo empresa]', error.message);
    return { error: 'Não foi possível criar a conta. Tente novamente.', email };
  }

  const link = `${siteUrl()}/auth/confirm?token_hash=${data.properties.hashed_token}`
    + `&type=${data.properties.verification_type}&next=${encodeURIComponent('/painel/nova-loja')}`;
  const sent = canEmail && await sendPlatformEmail(email, {
    subject: 'Confirme o seu e-mail para criar a loja',
    title: `Bem-vindo à Brivon, ${storeName}`,
    intro: `Confirme o e-mail para criar a loja e começar os ${TRIAL_DAYS} dias grátis. O link é válido durante 24 horas.`,
    button: { text: 'Confirmar e criar a loja', href: link },
    footer: 'Se não pediu este registo, ignore esta mensagem.',
  });
  if (sent) return { ok: `Enviámos um e-mail para ${email}. Abra o link para confirmar e criar a loja (veja também o spam).` };
  if (showDevLinks()) return { ok: 'Modo de desenvolvimento: o e-mail não foi enviado. Abra este link para confirmar a conta.', link };
  return { error: 'Não foi possível enviar o e-mail de confirmação. Tente daqui a alguns minutos.', email };
}
