'use server';

import { revalidatePath } from 'next/cache';
import { EMAIL_RE, findOrInviteUser, requireUser, type ActionState } from '@/lib/auth';
import { testInvoicing, type InvoicingProviderName } from '@/lib/invoicing';
import { sendStoreEmail } from '@/lib/notify';
import { testCtt } from '@/lib/shipping/ctt';
import { isSupportOnly, SUPPORT_READ_ONLY } from '@/lib/painel';
import { featureLockedMessage, hasFeature, type Feature } from '@/lib/plans';
import { serverClient } from '@/lib/supabase-server';
import { STORE_SLUG_RE } from '@/lib/tenant';
import { ASPECTS, FONTS, isValidAccent, PALETTES, TEMPLATES, VERTICALS, whatsappLink } from '@/lib/verticals';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LOGO_TYPES: Record<string, string> = {
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/avif': 'avif', 'image/svg+xml': 'svg',
};
const ROLES = ['owner', 'admin', 'orders_manager', 'catalog_manager'];

// Nome, link e logótipo. A permissão (owner/admin) é garantida pelo RLS e pelas policies do Storage.
export async function updateStore(storeId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  await requireUser();
  if (!UUID_RE.test(storeId)) return { error: 'Loja inválida.' };
  if (await isSupportOnly(storeId)) return { error: SUPPORT_READ_ONLY };

  const name = String(form.get('name') ?? '').trim();
  const slug = String(form.get('slug') ?? '').trim();
  if (!name || name.length > 120) return { error: 'O nome é obrigatório (máx. 120 caracteres).' };
  if (!STORE_SLUG_RE.test(slug)) {
    return { error: 'O link só pode ter letras, números e hífens (3 a 63 caracteres), sem começar ou acabar em hífen.' };
  }

  const db = await serverClient();
  const changes: { name: string; slug: string; logo_path?: string } = { name, slug };

  const logo = form.get('logo');
  if (logo instanceof File && logo.size > 0) {
    const ext = LOGO_TYPES[logo.type];
    if (!ext) return { error: 'O logótipo tem de ser PNG, JPG, WebP, AVIF ou SVG.' };
    if (logo.size > 5 * 1024 * 1024) return { error: 'O logótipo não pode ter mais de 5 MB.' };
    const path = `${storeId}/logo-${Date.now()}.${ext}`;
    const { error } = await db.storage.from('store-assets').upload(path, logo, { contentType: logo.type });
    if (error) return { error: 'Sem permissão para alterar o logótipo desta loja.' };
    changes.logo_path = path;
  }

  const { data, error } = await db.from('stores').update(changes).eq('id', storeId).select('id');
  if (error?.code === '23505') return { error: 'Esse link já está a ser usado por outra loja.' };
  if (error?.code === '23514') return { error: 'Esse link é reservado. Escolha outro.' };
  if (error) return { error: 'Não foi possível guardar.' };
  if (!data?.length) return { error: 'Sem permissão para editar esta loja.' };

  revalidatePath('/', 'layout');
  return { ok: 'Alterações guardadas.' };
}

// Convite de membros da equipa: só o owner (validado aqui e pelo RLS no insert).
export async function inviteMember(storeId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser();
  if (!UUID_RE.test(storeId)) return { error: 'Loja inválida.' };
  if (await isSupportOnly(storeId)) return { error: SUPPORT_READ_ONLY };
  const email = String(form.get('email') ?? '').trim().toLowerCase();
  const role = String(form.get('role') ?? '');
  if (!EMAIL_RE.test(email)) return { error: 'Indique um e-mail válido.' };
  if (!ROLES.includes(role)) return { error: 'Papel inválido.' };

  const db = await serverClient();
  const { data: me } = await db
    .from('store_members').select('role')
    .eq('store_id', storeId).eq('user_id', user.id).is('deleted_at', null).maybeSingle();
  if (me?.role !== 'owner') return { error: 'Só o owner pode convidar membros.' };

  const found = await findOrInviteUser(email);
  if ('error' in found) return { error: found.error };

  const { error } = await db.from('store_members')
    .insert({ store_id: storeId, user_id: found.userId, role, invited_by: user.id });
  if (error?.code === 'PT001') return { error: error.message };
  if (error?.code === '23505') return { error: 'Essa pessoa já faz parte da equipa.' };
  if (error) return { error: 'Não foi possível adicionar o membro.' };

  revalidatePath(`/painel/${storeId}`, 'layout');
  if (found.link) return { ok: `${email} foi adicionado à equipa. Falta enviar-lhe o convite.`, link: found.link };
  return { ok: found.invited ? `Convite enviado para ${email}.` : `${email} foi adicionado à equipa.` };
}

export async function removeMember(storeId: string, memberId: string): Promise<void> {
  await requireUser();
  if (!UUID_RE.test(storeId) || !UUID_RE.test(memberId)) return;
  if (await isSupportOnly(storeId)) return;
  const db = await serverClient();
  // RLS: só o owner; trigger: a loja nunca fica sem owner.
  await db.from('store_members').update({ deleted_at: new Date().toISOString() })
    .eq('id', memberId).eq('store_id', storeId);
  revalidatePath(`/painel/${storeId}`, 'layout');
}

// ---------------------------------------------------------------------------- Dados legais
export async function updateLegal(storeId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  await requireUser();
  if (!UUID_RE.test(storeId)) return { error: 'Loja inválida.' };
  if (await isSupportOnly(storeId)) return { error: SUPPORT_READ_ONLY };
  const s = (k: string) => String(form.get(k) ?? '').trim();
  const nif = s('nif');
  const email = s('email').toLowerCase();
  if (nif && !/^\d{9}$/.test(nif)) return { error: 'O NIF tem 9 dígitos.' };
  if (email && !EMAIL_RE.test(email)) return { error: 'E-mail inválido.' };
  if (s('postal_code') && !/^\d{4}-\d{3}$/.test(s('postal_code'))) return { error: 'Código postal no formato 1000-001.' };
  const db = await serverClient();
  const { data } = await db.from('stores').update({
    legal_name: s('legal_name') || null, nif: nif || null, email: email || null, phone: s('phone') || null,
    address: { line1: s('line1'), postal_code: s('postal_code'), city: s('city'), country: 'PT' },
  }).eq('id', storeId).select('id');
  if (!data?.length) return { error: 'Só o owner ou um administrador podem alterar os dados legais.' };
  revalidatePath('/', 'layout');
  return { ok: 'Dados guardados.' };
}

// ---------------------------------------------------------------------------- Domínios
const HOST_RE = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;

export async function addDomain(storeId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  await requireUser();
  if (!UUID_RE.test(storeId)) return { error: 'Loja inválida.' };
  if (await isSupportOnly(storeId)) return { error: SUPPORT_READ_ONLY };
  const hostname = String(form.get('hostname') ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (!HOST_RE.test(hostname)) return { error: 'Domínio inválido (ex.: www.aminhaloja.pt).' };
  if (/(^|\.)brivon\.pt$/.test(hostname) || hostname.endsWith('.netlify.app')) return { error: 'Esse domínio pertence à plataforma.' };
  const db = await serverClient();
  const { count } = await db.from('store_domains').select('id', { count: 'exact', head: true }).eq('store_id', storeId).is('deleted_at', null);
  const { error } = await db.from('store_domains').insert({ store_id: storeId, hostname, is_primary: !count });
  if (error?.code === '23505') return { error: 'Esse domínio já está associado a uma loja.' };
  if (error?.code === 'PT001') return { error: error.message };
  if (error) return { error: 'Sem permissão para adicionar domínios.' };
  revalidatePath(`/painel/${storeId}/definicoes`);
  return { ok: `${hostname} adicionado. Falta configurar o DNS (instruções abaixo).` };
}

export async function removeDomain(storeId: string, domainId: string): Promise<void> {
  await requireUser();
  if (!UUID_RE.test(storeId) || !UUID_RE.test(domainId)) return;
  if (await isSupportOnly(storeId)) return;
  const db = await serverClient();
  await db.from('store_domains').update({ deleted_at: new Date().toISOString(), is_primary: false }).eq('id', domainId).eq('store_id', storeId);
  revalidatePath(`/painel/${storeId}/definicoes`);
}

// ---------------------------------------------------------------------------- Integrações
const PROVIDERS = ['stripe', 'ifthenpay', 'easypay', 'moloni', 'invoicexpress', 'ctt', 'dpd', 'gls', 'resend'];

// Guarda a configuração pública e envia o segredo para o Vault (nunca fica legível pela API).
export async function connectIntegration(storeId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  await requireUser();
  if (!UUID_RE.test(storeId)) return { error: 'Loja inválida.' };
  if (await isSupportOnly(storeId)) return { error: SUPPORT_READ_ONLY };
  const provider = String(form.get('provider') ?? '');
  const mode = form.get('mode') === 'live' ? 'live' : 'test';
  const publicId = String(form.get('public_id') ?? '').trim();
  const secret = String(form.get('secret') ?? '').trim();
  if (!PROVIDERS.includes(provider)) return { error: 'Serviço inválido.' };
  const feature: Feature | undefined = ({ moloni: 'invoicing', invoicexpress: 'invoicing', ctt: 'ctt' } as Record<string, Feature>)[provider];
  if (feature && !(await hasFeature(storeId, feature))) return { error: await featureLockedMessage(feature) };
  if (!secret) return { error: 'Indique a chave / credenciais (ficam encriptadas no Vault).' };

  const db = await serverClient();
  const { data: existing } = await db.from('store_integrations').select('id, config')
    .eq('store_id', storeId).eq('provider', provider).eq('mode', mode).is('deleted_at', null).maybeSingle();
  const config = { ...(existing?.config ?? {}), ...(publicId ? { account_id: publicId } : {}) };
  let id = existing?.id as string | undefined;
  if (id) {
    const { error } = await db.from('store_integrations').update({ config, is_active: true }).eq('id', id);
    if (error) return { error: 'Sem permissão para alterar integrações.' };
  } else {
    const { data, error } = await db.from('store_integrations')
      .insert({ store_id: storeId, provider, mode, config, is_active: true }).select('id').single();
    if (error?.code === '23505') return { error: 'Esse identificador de conta já está ligado a outra loja.' };
    if (error) return { error: 'Sem permissão para adicionar integrações.' };
    id = data.id;
  }
  const { error } = await db.rpc('set_store_integration_secret', { p_integration_id: id, p_secret: secret });
  if (error) return { error: 'Não foi possível guardar o segredo.' };
  revalidatePath(`/painel/${storeId}`, 'layout');
  return { ok: 'Ligação guardada. A chave ficou encriptada e não volta a ser mostrada.' };
}

// "Testar ligação" dos programas de faturação, CTT e Resend: confirma as credenciais.
export async function testIntegration(storeId: string, provider: string, _prev: ActionState): Promise<ActionState> {
  const user = await requireUser();
  if (!UUID_RE.test(storeId) || !['moloni', 'invoicexpress', 'resend', 'ctt'].includes(provider)) return { error: 'Serviço inválido.' };
  if (await isSupportOnly(storeId)) return { error: SUPPORT_READ_ONLY };
  const db = await serverClient();
  if (provider === 'resend') {
    const { data: store } = await db.from('stores').select('id, name, email').eq('id', storeId).maybeSingle();
    if (!store) return { error: 'Sem permissão.' };
    const to = store.email || user.email;
    if (!to) return { error: 'Defina primeiro o e-mail de contacto da loja.' };
    const ok = await sendStoreEmail(store, to, {
      subject: 'Teste de envio de e-mail',
      title: 'O envio de e-mail está a funcionar',
      intro: `Este é um e-mail de teste enviado a partir do painel da loja ${store.name}.`,
    });
    return ok ? { ok: `E-mail de teste enviado para ${to}.` } : { error: 'Não foi possível enviar. Confirme a API key e se o domínio já tem SPF/DKIM verificados no Resend.' };
  }
  const { data } = await db.from('store_integrations').select('id')
    .eq('store_id', storeId).eq('provider', provider).eq('is_active', true).is('deleted_at', null).limit(1);
  if (!data?.length) return { error: 'Guarde primeiro as credenciais.' };
  if (provider === 'ctt') return testCtt(storeId);
  return testInvoicing(storeId, provider as InvoicingProviderName);
}

// ---------------------------------------------------------------------------- Operação (alertas e devoluções)
export async function updateOperations(storeId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  await requireUser();
  if (!UUID_RE.test(storeId)) return { error: 'Loja inválida.' };
  if (await isSupportOnly(storeId)) return { error: SUPPORT_READ_ONLY };
  const returnDays = Number(String(form.get('return_days') ?? '14').trim());
  if (!Number.isInteger(returnDays) || returnDays < 14 || returnDays > 365) {
    return { error: 'O prazo de devolução tem de ser entre 14 dias (mínimo legal, DL 24/2014) e 365 dias.' };
  }
  const staffAlerts = form.get('staff_alerts') === 'on';
  const db = await serverClient();
  const { data: current } = await db.from('stores').select('settings').eq('id', storeId).maybeSingle();
  const settings = {
    ...((current?.settings as Record<string, unknown>) ?? {}),
    return_days: String(returnDays),
    staff_alerts: staffAlerts,
  };
  const { data } = await db.from('stores').update({ settings }).eq('id', storeId).select('id');
  if (!data?.length) return { error: 'Só o owner ou um administrador podem alterar estas definições.' };
  revalidatePath(`/painel/${storeId}`, 'layout');
  return { ok: 'Definições operacionais guardadas.' };
}

export async function disableIntegration(storeId: string, integrationId: string): Promise<void> {
  await requireUser();
  if (!UUID_RE.test(storeId) || !UUID_RE.test(integrationId)) return;
  if (await isSupportOnly(storeId)) return;
  const db = await serverClient();
  await db.from('store_integrations').update({ is_active: false }).eq('id', integrationId).eq('store_id', storeId);
  revalidatePath(`/painel/${storeId}`, 'layout');
}

// ---------------------------------------------------------------------------- Aparência e conteúdos da loja
const URL_RE = /^https:\/\/[^\s]+\.[^\s]+$/i;

export async function updateAppearance(storeId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  await requireUser();
  if (!UUID_RE.test(storeId)) return { error: 'Loja inválida.' };
  if (await isSupportOnly(storeId)) return { error: SUPPORT_READ_ONLY };
  const s = (k: string) => String(form.get(k) ?? '').trim();

  const vertical = s('vertical');
  const palette = s('palette');
  const font = s('font');
  const aspect = s('image_aspect');
  const template = s('template');
  if (!(vertical in VERTICALS)) return { error: 'Escolha o ramo de atividade.' };
  if (!(template in TEMPLATES)) return { error: 'Escolha o modelo da loja.' };
  if (!(palette in PALETTES)) return { error: 'Escolha uma paleta de cores.' };
  if (!(font in FONTS) || !(aspect in ASPECTS)) return { error: 'Escolha o tipo de letra e o formato das fotografias.' };

  const accent = form.get('custom_accent') === 'on' ? s('accent').toLowerCase() : '';
  if (accent && !isValidAccent(accent)) {
    return { error: 'Essa cor é demasiado clara para botões com texto branco. Escolha um tom mais escuro.' };
  }

  const texts = { tagline: [s('tagline'), 90], hero_text: [s('hero_text'), 300], free_shipping_banner: [s('free_shipping_banner'), 120] } as const;
  for (const [, [value, max]] of Object.entries(texts)) {
    if (value.length > max) return { error: `Os textos têm limite de caracteres (slogan 90, apresentação 300, faixa 120).` };
  }
  const links = { instagram_url: s('instagram_url'), facebook_url: s('facebook_url'), tiktok_url: s('tiktok_url') };
  for (const [k, v] of Object.entries(links)) {
    if (v && !URL_RE.test(v)) return { error: `O link de ${k.split('_')[0]} tem de começar por https://` };
  }
  const whatsapp = s('whatsapp');
  if (whatsapp && !whatsappLink(whatsapp)) return { error: 'Número de WhatsApp inválido (ex.: 912 345 678).' };

  const db = await serverClient();
  const { data: current } = await db.from('stores').select('settings').eq('id', storeId).maybeSingle();
  if (!current) return { error: 'Não foi possível ler as definições da loja.' };
  // Junta às definições atuais (há chaves que não estão neste formulário) e remove as vazias.
  const merged: Record<string, unknown> = {
    ...((current?.settings as Record<string, unknown>) ?? {}),
    vertical, template, palette, font, image_aspect: aspect, accent,
    tagline: texts.tagline[0], hero_text: texts.hero_text[0], free_shipping_banner: texts.free_shipping_banner[0],
    ...links, whatsapp,
  };
  const settings = Object.fromEntries(Object.entries(merged).filter(([, v]) => v !== '' && v != null));

  const { data } = await db.from('stores').update({ settings }).eq('id', storeId).eq('settings', JSON.stringify(current.settings)).select('id');
  if (!data?.length) return { error: 'Não foi possível guardar a aparência. Atualize a página e tente novamente.' };
  revalidatePath('/', 'layout');
  return { ok: 'Loja atualizada. As alterações já estão visíveis na loja.' };
}

// ---------------------------------------------------------------------------- Publicação
// O owner publica a loja (a BD recusa se a Brivon a tiver suspendido).
export async function publishStore(storeId: string): Promise<void> {
  await requireUser();
  if (!UUID_RE.test(storeId) || await isSupportOnly(storeId)) return;
  const db = await serverClient();
  await db.rpc('store_set_published', { p_store_id: storeId, p_published: true });
  revalidatePath(`/painel/${storeId}`, 'layout');
  revalidatePath('/', 'layout');
}
