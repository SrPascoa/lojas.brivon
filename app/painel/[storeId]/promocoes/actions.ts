'use server';

import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import type { ActionState } from '@/lib/auth';
import { sendGiftCardEmail } from '@/lib/notify';
import { getStoreContext, parseEuros, slugify, str } from '@/lib/painel';
import { featureLockedMessage, hasFeature } from '@/lib/plans';

// Cupões, descontos automáticos e cartões-oferta: criar/editar é do owner/admin (RLS/RPC).

function toIso(date: string, endOfDay = false): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  return new Date(`${date}T${endOfDay ? '23:59:59' : '00:00:00'}`).toISOString();
}

export async function createCoupon(storeId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const { db } = await getStoreContext(storeId);
  const isAutomatic = str(form, 'mode') === 'auto';
  const title = str(form, 'title').slice(0, 120);
  let code = str(form, 'code').toUpperCase().replace(/\s+/g, '');

  if (isAutomatic) {
    if (!title) return { error: 'Indique o nome da promoção automática (ex.: Saldos de Inverno).' };
    const baseSlug = slugify(title).toUpperCase().slice(0, 18) || 'PROMO';
    code = `AUTO-${baseSlug}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  } else if (!/^[A-Z0-9_-]{3,32}$/.test(code)) {
    return { error: 'O código deve ter 3 a 32 letras, números, "-" ou "_".' };
  }

  const type = str(form, 'type');
  let value = 0;
  if (type === 'percent') {
    const pct = Number(str(form, 'value').replace(',', '.'));
    if (!(pct > 0 && pct <= 100)) return { error: 'Percentagem entre 1 e 100.' };
    value = Math.round(pct * 100);
  } else if (type === 'fixed') {
    const cents = parseEuros(form.get('value'));
    if (!cents) return { error: 'Indique o valor do desconto em euros.' };
    value = cents;
  } else if (type !== 'free_shipping') return { error: 'Tipo de promoção inválido.' };

  const min = str(form, 'min_subtotal') ? parseEuros(form.get('min_subtotal')) : 0;
  if (min == null) return { error: 'Compra mínima inválida.' };
  const maxUses = str(form, 'max_uses') ? Number(str(form, 'max_uses')) : null;
  if (maxUses != null && !(Number.isInteger(maxUses) && maxUses > 0)) return { error: 'Limite de utilizações inválido.' };
  const perCustomer = str(form, 'max_uses_per_customer') ? Number(str(form, 'max_uses_per_customer')) : null;
  const starts = str(form, 'starts_at') ? toIso(str(form, 'starts_at')) : null;
  const ends = str(form, 'ends_at') ? toIso(str(form, 'ends_at'), true) : null;
  if (starts && ends && ends <= starts) return { error: 'A data de fim tem de ser depois da de início.' };

  const { error } = await db.from('coupons').insert({
    store_id: storeId, code, title: isAutomatic ? title : (title || null), is_automatic: isAutomatic,
    type, value, min_subtotal_cents: min, max_uses: maxUses,
    max_uses_per_customer: perCustomer && perCustomer > 0 ? perCustomer : null, starts_at: starts, ends_at: ends,
  });
  if (error?.code === '23505') return { error: `Já existe um cupão ${code}.` };
  if (error?.code === '42501') return { error: 'Só o owner ou um administrador podem criar promoções.' };
  if (error) return { error: 'Não foi possível criar a promoção.' };
  revalidatePath(`/painel/${storeId}/promocoes`);
  return { ok: isAutomatic ? `Promoção automática "${title}" ativada.` : `Cupão ${code} criado.` };
}

export async function toggleCoupon(storeId: string, couponId: string, active: boolean): Promise<void> {
  const { db } = await getStoreContext(storeId);
  await db.from('coupons').update({ is_active: active }).eq('id', couponId).eq('store_id', storeId);
  revalidatePath(`/painel/${storeId}/promocoes`);
}

export async function deleteCoupon(storeId: string, couponId: string): Promise<void> {
  const { db } = await getStoreContext(storeId);
  await db.from('coupons').update({ deleted_at: new Date().toISOString(), is_active: false }).eq('id', couponId).eq('store_id', storeId);
  revalidatePath(`/painel/${storeId}/promocoes`);
}

export async function issueGiftCard(storeId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const { db } = await getStoreContext(storeId);
  if (!(await hasFeature(storeId, 'gift_cards'))) return { error: await featureLockedMessage('gift_cards') };
  const cents = parseEuros(form.get('amount'));
  if (!cents || cents < 100 || cents > 500000) return { error: 'Indique um valor entre 1,00 € e 5 000,00 €.' };
  const email = str(form, 'recipient_email').toLowerCase() || null;
  const name = str(form, 'recipient_name') || null;
  const note = str(form, 'note') || null;
  const customCode = str(form, 'custom_code').toUpperCase() || null;
  const expiresAt = str(form, 'expires_at') ? toIso(str(form, 'expires_at'), true) : null;

  const { data, error } = await db.rpc('gift_card_issue', {
    p_store_id: storeId, p_amount_cents: cents, p_recipient_email: email,
    p_recipient_name: name, p_note: note, p_expires_at: expiresAt, p_custom_code: customCode,
  });
  if (error?.code === 'PT001') return { error: error.message };
  if (error?.code === '42501') return { error: 'Só o owner ou um administrador podem emitir cartões-oferta.' };
  if (error || !data) return { error: 'Não foi possível emitir o cartão-oferta.' };

  const card = data as { id: string; code: string; recipient_email: string | null };
  if (card.recipient_email) after(() => sendGiftCardEmail(card.id));
  revalidatePath(`/painel/${storeId}/promocoes`);
  return {
    ok: card.recipient_email
      ? `Cartão-oferta ${card.code} emitido e enviado para ${card.recipient_email}.`
      : `Cartão-oferta ${card.code} emitido.`,
  };
}

export async function toggleGiftCard(storeId: string, cardId: string, active: boolean): Promise<void> {
  const { db } = await getStoreContext(storeId);
  await db.rpc('gift_card_toggle', { p_card_id: cardId, p_active: active });
  revalidatePath(`/painel/${storeId}/promocoes`);
}
