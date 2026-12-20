'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { EMAIL_RE, findOrInviteUser, isPlatformAdmin, requireUser, siteUrl, type ActionState } from '@/lib/auth';
import { formatDate, parseEuros, UUID_RE } from '@/lib/painel';
import { FEATURES, listPlans, RECOMMENDED_PLAN } from '@/lib/plans';
import { adminClient, serverClient } from '@/lib/supabase-server';
import { STORE_SLUG_RE } from '@/lib/tenant';
import { applyVerticalPreset } from '@/lib/store-setup';
import { notifyConfirmed, notifyRejected, type Transfer } from '@/lib/transfers';
import { VERTICALS, type VerticalId } from '@/lib/verticals';

// Developer Console: empresas, planos, faturação da Brivon, transferências, avisos, suporte e erros.
// Cada ação confirma que quem chama é admin da plataforma; a base de dados volta a confirmar.

export async function createStore(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireUser();
  if (!(await isPlatformAdmin())) return { error: 'Sem permissão.' };

  const name = String(form.get('name') ?? '').trim();
  const slug = String(form.get('slug') ?? '').trim();
  const email = String(form.get('owner_email') ?? '').trim().toLowerCase();
  const vertical = String(form.get('vertical') ?? '') as VerticalId;
  const planCode = String(form.get('plan_code') ?? 'crescimento').trim() || 'crescimento';
  if (!name || name.length > 120) return { error: 'O nome é obrigatório (máx. 120 caracteres).' };
  if (!STORE_SLUG_RE.test(slug)) return { error: 'Link inválido: letras, números e hífens (3 a 63 caracteres).' };
  if (!EMAIL_RE.test(email)) return { error: 'Indique o e-mail do CEO.' };
  if (!(vertical in VERTICALS)) return { error: 'Escolha o ramo de atividade.' };

  const db = await serverClient();
  const { data: taken } = await db.from('stores').select('id').ilike('slug', slug).limit(1);
  if (taken?.length) return { error: 'Esse link já está a ser usado.' };

  const owner = await findOrInviteUser(email);
  if ('error' in owner) return { error: owner.error };

  const { data: storeId, error } = await db.rpc('create_store', { p_name: name, p_slug: slug, p_owner_user_id: owner.userId });
  if (error?.code === '23505') return { error: 'Esse link já está a ser usado.' };
  if (error?.code === '23514') return { error: 'Esse link é reservado. Escolha outro.' };
  if (error || !storeId) return { error: 'Não foi possível criar a loja.' };

  const preset = VERTICALS[vertical];
  const admin = adminClient();
  // Loja criada pela Brivon: acordo direto (pede plano), loja interna (acesso completo, sem faturação) ou experiência de 14 dias (sem plano escolhido).
  const mode = String(form.get('billing_status') ?? 'trial');
  const internal = mode === 'internal';
  const billing = mode === 'active' || internal ? 'active' : 'trial';
  const validPlans = new Set((await listPlans()).map((p) => p.code));
  const resolvedPlan = internal ? (validPlans.has('profissional') ? 'profissional' : RECOMMENDED_PLAN)
    : mode === 'active' && validPlans.has(planCode) ? planCode
    : RECOMMENDED_PLAN;
  await admin.from('stores').update({
    plan_code: resolvedPlan,
    billing_status: billing,
    ...(billing === 'active' ? { trial_ends_at: null } : {}),
    ...(internal ? { internal: true } : {}),
  }).eq('id', storeId);
  await applyVerticalPreset(admin, storeId, vertical, name);

  revalidatePath('/developer', 'layout');
  const created = `Loja criada (${preset.label}).`;
  if (owner.link) return { ok: `${created} Falta enviar o convite a ${email}.`, link: owner.link };
  return {
    ok: owner.invited
      ? `${created} Convite enviado para ${email}.`
      : `${created} Atribuída a ${email} (já tinha conta).`,
  };
}

export async function setStoreStatus(storeId: string, status: 'active' | 'suspended'): Promise<void> {
  await requireUser();
  if (status !== 'active' && status !== 'suspended') return;
  const db = await serverClient();
  await db.rpc('set_store_status', { p_store_id: storeId, p_status: status });
  revalidatePath('/developer', 'layout');
}

export async function updateStorePlan(storeId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  await requireUser();
  if (!(await isPlatformAdmin()) || !UUID_RE.test(storeId)) return { error: 'Sem permissão.' };
  const planCode = String(form.get('plan_code') ?? '').trim();
  const billingStatus = String(form.get('billing_status') ?? 'active').trim();
  const rawMonthly = String(form.get('custom_monthly') ?? '').trim();

  const customMonthly = rawMonthly ? parseEuros(rawMonthly) : null;
  if (rawMonthly && customMonthly == null) return { error: 'Mensalidade personalizada inválida.' };

  const db = await serverClient();
  const { error } = await db.rpc('platform_set_store_plan', {
    p_store_id: storeId, p_plan_code: planCode, p_billing_status: billingStatus,
    p_custom_monthly_cents: customMonthly, p_custom_commission_bp: null, // planos só com mensalidade
  });
  if (error) return { error: error.code === 'PT001' ? error.message : 'Não foi possível atualizar o plano.' };
  revalidatePath('/developer', 'layout');
  return { ok: 'Plano atualizado.' };
}

export async function generateInvoicesAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireUser();
  if (!(await isPlatformAdmin())) return { error: 'Sem permissão.' };
  const month = String(form.get('month') ?? '').trim();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return { error: 'Indique o mês no formato AAAA-MM.' };
  const db = await serverClient();
  const { data, error } = await db.rpc('platform_generate_invoices', { p_month: month });
  if (error) return { error: error.code === 'PT001' ? error.message : 'Não foi possível emitir as faturas.' };
  revalidatePath('/developer', 'layout');
  const count = Number(data ?? 0);
  return { ok: count > 0 ? `${count} fatura(s) emitida(s) para ${month}.` : `Nenhuma fatura nova a emitir para ${month} (já emitidas ou sem valores a cobrar).` };
}

export async function markInvoicePaidAction(invoiceId: string): Promise<void> {
  await requireUser();
  if (!(await isPlatformAdmin()) || !UUID_RE.test(invoiceId)) return;
  const db = await serverClient();
  await db.rpc('platform_mark_invoice_paid', { p_invoice_id: invoiceId, p_payment_ref: 'Confirmado pela Brivon' });
  revalidatePath('/developer', 'layout');
}

export async function resolveErrorsAction(ids: string[]): Promise<void> {
  await requireUser();
  if (!(await isPlatformAdmin()) || !ids.every((id) => UUID_RE.test(id))) return;
  const db = await serverClient();
  const { error } = await db.rpc('platform_resolve_errors', { p_ids: ids });
  if (error) throw new Error(error.message);
  revalidatePath('/developer', 'layout');
}

// ---------------------------------------------------------------------------- Modo suporte (só leitura)
// Abre o painel da loja só para consulta, com motivo obrigatório e prazo de 60 minutos.
// O owner da loja vê o acesso nas Definições; a base de dados impede qualquer alteração.
export async function startSupportAction(storeId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  await requireUser();
  if (!(await isPlatformAdmin()) || !UUID_RE.test(storeId)) return { error: 'Sem permissão.' };
  const reason = String(form.get('reason') ?? '').trim();
  const db = await serverClient();
  const { error } = await db.rpc('platform_support_start', { p_store_id: storeId, p_reason: reason });
  if (error) return { error: error.code === 'PT001' ? error.message : 'Não foi possível iniciar o modo suporte.' };
  redirect(`/painel/${storeId}`);
}

export async function endSupportAction(storeId: string): Promise<void> {
  await requireUser();
  const db = await serverClient();
  await db.rpc('platform_support_end');
  redirect(UUID_RE.test(storeId) ? `/developer/empresas/${storeId}` : '/developer/empresas');
}

// ---------------------------------------------------------------------------- Equipa da empresa
// Novo owner (CEO) da loja: os owners anteriores passam a administradores.
export async function setStoreOwnerAction(storeId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  await requireUser();
  if (!(await isPlatformAdmin()) || !UUID_RE.test(storeId)) return { error: 'Sem permissão.' };
  const email = String(form.get('email') ?? '').trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return { error: 'Indique o e-mail do novo owner.' };

  const owner = await findOrInviteUser(email);
  if ('error' in owner) return { error: owner.error };
  const db = await serverClient();
  const { error } = await db.rpc('platform_set_store_owner', { p_store_id: storeId, p_user_id: owner.userId });
  if (error) return { error: error.code === 'PT001' ? error.message : 'Não foi possível trocar o owner.' };

  revalidatePath(`/developer/empresas/${storeId}`);
  if (owner.link) return { ok: `${email} é agora o owner. Falta enviar-lhe o convite.`, link: owner.link };
  return { ok: owner.invited ? `${email} é agora o owner. Convite enviado.` : `${email} é agora o owner da loja.` };
}

// Link de acesso para um membro da equipa: convite (se nunca entrou) ou definição de nova palavra-passe.
export async function memberAccessLinkAction(storeId: string, userId: string, _prev: ActionState): Promise<ActionState> {
  await requireUser();
  if (!(await isPlatformAdmin()) || !UUID_RE.test(storeId) || !UUID_RE.test(userId)) return { error: 'Sem permissão.' };
  const admin = adminClient();
  const { data: member } = await admin.from('store_members').select('id')
    .eq('store_id', storeId).eq('user_id', userId).is('deleted_at', null).maybeSingle();
  if (!member) return { error: 'Este utilizador já não pertence à equipa da loja.' };
  const { data: found } = await admin.auth.admin.getUserById(userId);
  const email = found.user?.email;
  if (!email) return { error: 'Conta sem e-mail.' };

  if (!found.user?.last_sign_in_at) {
    const { data, error } = await admin.auth.admin.generateLink({ type: 'invite', email, options: { redirectTo: `${siteUrl()}/auth/aceitar` } });
    if (!error && data.properties?.action_link) return { ok: `Novo convite para ${email}.`, link: data.properties.action_link };
  }
  const { data, error } = await admin.auth.admin.generateLink({ type: 'recovery', email });
  if (error || !data.properties?.hashed_token) return { error: 'Não foi possível gerar o link.' };
  const link = `${siteUrl()}/auth/confirm?token_hash=${data.properties.hashed_token}&type=recovery&next=${encodeURIComponent('/nova-palavra-passe')}`;
  return { ok: `Link para ${email} definir uma nova palavra-passe.`, link };
}

// ---------------------------------------------------------------------------- Transferências bancárias
// Confirmar ativa o plano por um ano; só depois de o dinheiro estar na conta da Brivon.
async function decideTransfer(fn: string, transferId: string, args: Record<string, unknown> = {}): Promise<{ error: string } | { transfer: Transfer }> {
  await requireUser();
  if (!(await isPlatformAdmin()) || !UUID_RE.test(transferId)) return { error: 'Sem permissão.' };
  const db = await serverClient();
  const { data, error } = await db.rpc(fn, { p_transfer_id: transferId, ...args });
  if (error) return { error: error.code === 'PT001' ? error.message : 'Não foi possível tratar o pedido.' };
  revalidatePath('/developer', 'layout');
  revalidatePath(`/painel/${(data as Transfer).store_id}`, 'layout');
  return { transfer: data as Transfer };
}

export async function confirmTransferAction(transferId: string, _prev: ActionState): Promise<ActionState> {
  const r = await decideTransfer('platform_transfer_confirm', transferId);
  if ('error' in r) return r;
  after(() => notifyConfirmed(r.transfer));
  return { ok: `${r.transfer.reference} confirmado. Falta emitir a fatura certificada.` };
}

export async function rejectTransferAction(transferId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const r = await decideTransfer('platform_transfer_reject', transferId, { p_reason: String(form.get('reason') ?? '') });
  if ('error' in r) return r;
  after(() => notifyRejected(r.transfer));
  return { ok: `${r.transfer.reference} recusado.` };
}

export async function reopenTransferAction(transferId: string, _prev: ActionState): Promise<ActionState> {
  const r = await decideTransfer('platform_transfer_reopen', transferId);
  return 'error' in r ? r : { ok: `${r.transfer.reference} reaberto por 7 dias.` };
}

// ---------------------------------------------------------------------------- Empresas
/** Chama uma função platform_* e traduz o erro (PT001 = mensagem já escrita para pessoas). */
async function consoleRpc(fn: string, args: Record<string, unknown>, failed: string): Promise<{ error: string } | { data: unknown }> {
  await requireUser();
  if (!(await isPlatformAdmin())) return { error: 'Sem permissão.' };
  const db = await serverClient();
  const { data, error } = await db.rpc(fn, args);
  if (error) return { error: error.code === 'PT001' ? error.message : failed };
  revalidatePath('/developer', 'layout');
  return { data };
}

export async function setStoreInternalAction(storeId: string, internal: boolean, _prev: ActionState): Promise<ActionState> {
  const r = await consoleRpc('platform_set_store_internal', { p_store_id: storeId, p_internal: internal }, 'Não foi possível guardar.');
  return 'error' in r ? r : { ok: internal ? 'Fora das métricas e da faturação.' : 'Volta a contar nas métricas e na faturação.' };
}

export async function extendTrialAction(storeId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const days = Number(form.get('days'));
  if (!Number.isInteger(days)) return { error: 'Indique o número de dias.' };
  const r = await consoleRpc('platform_extend_trial', { p_store_id: storeId, p_days: days }, 'Não foi possível prolongar a experiência.');
  return 'error' in r ? r : { ok: `Experiência grátis até ${formatDate(r.data as string)}.` };
}

// ---------------------------------------------------------------------------- Planos e preços
export async function updatePlanAction(code: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const monthly = parseEuros(form.get('monthly'));
  if (monthly == null) return { error: 'Mensalidade inválida.' };
  const limit = (name: string) => {
    const raw = String(form.get(name) ?? '').trim();
    return raw === '' ? null : /^\d{1,7}$/.test(raw) ? Number(raw) : NaN;
  };
  const [products, members] = [limit('max_products'), limit('max_members')];
  if (Number.isNaN(products) || Number.isNaN(members)) return { error: 'Os limites são números inteiros (vazio = ilimitado).' };
  const r = await consoleRpc('platform_update_plan', {
    p_code: code, p_name: String(form.get('name') ?? ''), p_tagline: String(form.get('tagline') ?? ''), p_monthly_cents: monthly,
    p_max_products: products, p_max_members: members, p_features: Object.keys(FEATURES).filter((x) => form.get(x) === 'on'),
  }, 'Não foi possível guardar o plano.');
  if ('error' in r) return r;
  revalidatePath('/planos');
  return { ok: 'Plano guardado. A página pública de preços já mostra os novos valores.' };
}

// ---------------------------------------------------------------------------- Avisos às empresas
export async function createAnnouncementAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireUser();
  if (!(await isPlatformAdmin())) return { error: 'Sem permissão.' };
  const text = (name: string) => String(form.get(name) ?? '').trim();
  const [title, body, severity, until] = [text('title'), text('body'), text('severity'), text('expires_on')];
  if (title.length < 3 || title.length > 120) return { error: 'O título deve ter 3 a 120 caracteres.' };
  if (body.length < 3 || body.length > 1000) return { error: 'O texto deve ter 3 a 1000 caracteres.' };
  if (!['info', 'warning', 'critical'].includes(severity)) return { error: 'Escolha o tipo de aviso.' };
  // Válido até ao fim do dia escolhido.
  const expires = until ? new Date(`${until}T23:59:59Z`) : null;
  if (expires && (Number.isNaN(expires.getTime()) || expires < new Date())) return { error: 'A data de fim já passou.' };

  const published = form.get('published') === 'on';
  const db = await serverClient();
  const { error } = await db.from('platform_announcements').insert({
    title, body, severity, plan_code: text('plan_code') || null, published, expires_at: expires?.toISOString() ?? null,
  });
  if (error) return { error: 'Não foi possível guardar o aviso.' };
  revalidatePath('/developer/avisos');
  return { ok: published ? 'Aviso publicado no painel das empresas.' : 'Rascunho guardado.' };
}

export async function updateAnnouncementAction(id: string, change: 'publish' | 'unpublish' | 'delete'): Promise<void> {
  await requireUser();
  if (!(await isPlatformAdmin()) || !UUID_RE.test(id)) return;
  const values = { publish: { published: true }, unpublish: { published: false }, delete: { deleted_at: new Date().toISOString() } }[change];
  if (!values) return;
  const db = await serverClient();
  const { error } = await db.from('platform_announcements').update(values).eq('id', id);
  if (error) throw new Error(error.message);
  revalidatePath('/developer/avisos');
}
