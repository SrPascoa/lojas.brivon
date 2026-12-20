'use server';

import { revalidatePath } from 'next/cache';
import type { ActionState } from '@/lib/auth';
import { getStoreContext, str } from '@/lib/painel';
import { hasFeature } from '@/lib/plans';

const PIXELS = ['ga4_id', 'meta_pixel_id', 'google_ads_id'];

const RULES: Record<string, RegExp | null> = {
  tagline: null,
  hero_text: null,
  free_shipping_banner: null,
  instagram_url: /^https:\/\/(www\.)?instagram\.com\/.+/,
  facebook_url: /^https:\/\/(www\.)?facebook\.com\/.+/,
  ga4_id: /^G-[A-Z0-9]{4,20}$/,
  meta_pixel_id: /^\d{10,20}$/,
  google_ads_id: /^AW-\d{6,15}$/,
};
const LABELS: Record<string, string> = {
  instagram_url: 'Instagram', facebook_url: 'Facebook', ga4_id: 'Google Analytics 4', meta_pixel_id: 'Meta Pixel', google_ads_id: 'Google Ads',
};

export async function updateMarketing(storeId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const { db, store } = await getStoreContext(storeId);
  const settings: Record<string, unknown> = { ...store.settings };
  // Sem o plano com pixels, os campos não aparecem: mantém-se o que estava guardado.
  const pixels = await hasFeature(storeId, 'marketing_pixels');
  for (const [key, re] of Object.entries(RULES)) {
    if (!pixels && PIXELS.includes(key)) continue;
    const value = str(form, key).slice(0, 200);
    if (value && re && !re.test(value)) return { error: `${LABELS[key]}: formato inválido.` };
    if (value) settings[key] = value; else delete settings[key];
  }
  const { data } = await db.from('stores').update({ settings }).eq('id', storeId).eq('settings', JSON.stringify(store.settings)).select('id');
  if (!data?.length) return { error: 'Só o owner ou um administrador podem alterar estas definições.' };
  revalidatePath('/', 'layout');
  return { ok: 'Guardado.' };
}
