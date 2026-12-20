'use server';

import { createHash } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import type { ActionState } from '@/lib/auth';
import { requirePermission, SUPPORT_READ_ONLY } from '@/lib/painel';
import { PROMO_COLORS, type HomeBanner } from '@/lib/verticals';

const formats: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif',
};

export async function saveBanner(storeId: string, kind: 'main_banner' | 'promo_banner', _prev: ActionState, form: FormData): Promise<ActionState> {
  const { db, role } = await requirePermission(storeId, 'store');
  if (role === 'support') return { error: SUPPORT_READ_ONLY };
  if (kind !== 'main_banner' && kind !== 'promo_banner') return { error: 'Banner inválido.' };
  const read = (key: string) => String(form.get(key) ?? '').trim();
  const patch: HomeBanner = { eyebrow: read('eyebrow') };
  if (kind === 'main_banner') {
    Object.assign(patch, { title: read('title'), description: read('description'), button: read('button'), category: read('category') });
  } else {
    patch.hidden = form.has('hidden');
  }
  if ((patch.eyebrow?.length ?? 0) > 60 || (patch.title?.length ?? 0) > 90 ||
      (patch.description?.length ?? 0) > 300 || (patch.button?.length ?? 0) > 45) {
    return { error: 'Um dos textos excede o limite de caracteres.' };
  }
  if (patch.category) {
    const { data } = await db.from('categories').select('id').eq('store_id', storeId)
      .eq('slug', patch.category).is('deleted_at', null).maybeSingle();
    if (!data) return { error: 'Escolha uma categoria da loja.' };
  }

  const editCards = kind === 'main_banner' && form.has('edit_side_cards');
  if (editCards) {
    const promoLabel = read('promo_label'), productLabel = read('product_label');
    const color = read('promo_color'), productId = read('featured_product');
    if (promoLabel.length > 40 || productLabel.length > 40 || !Object.hasOwn(PROMO_COLORS, color)) {
      return { error: 'Verifique a cor e as etiquetas dos cartões (máximo de 40 caracteres).' };
    }
    if (productId) {
      const { data } = await db.from('products').select('id').eq('store_id', storeId)
        .eq('id', productId).is('deleted_at', null).maybeSingle();
      if (!data) return { error: 'Escolha um produto desta loja.' };
    }
    patch.sideCards = { promoLabel, productLabel, productId, promoColor: color as keyof typeof PROMO_COLORS,
      hidePromo: form.has('hide_promo'), hideProduct: form.has('hide_product') };
  }
  const file = form.get('photo');
  if (file instanceof File && file.size) {
    const extension = formats[file.type];
    if (!extension || file.size > 5 * 1024 * 1024) return { error: 'Escolha uma imagem JPG, PNG, WebP ou AVIF até 5 MB.' };
    const hash = createHash('sha256').update(Buffer.from(await file.arrayBuffer())).digest('hex');
    patch.image = `${storeId}/banners/${hash}.${extension}`;
    const { error } = await db.storage.from('store-assets').upload(patch.image, file, { contentType: file.type });
    // Um ficheiro idêntico já está disponível no mesmo caminho público.
    if (error && error.status !== 409 && !('code' in error && ['Duplicate', 'ResourceAlreadyExists'].includes(String(error.code)))) {
      return { error: 'Não foi possível carregar a fotografia. Tente novamente.' };
    }
  }
  const { data: current } = await db.from('stores').select('settings').eq('id', storeId).single();
  if (!current) return { error: 'Não foi possível ler as definições da loja.' };
  if (kind === 'main_banner' && !editCards) patch.sideCards = current.settings?.main_banner?.sideCards;
  if (!patch.image && !form.has('automatic_photo')) patch.image = current.settings?.[kind]?.image;
  const banner = Object.fromEntries(Object.entries(patch).filter(([, value]) => Boolean(value)));
  const settings = { ...current.settings };
  if (Object.keys(banner).length) settings[kind] = banner;
  else delete settings[kind];
  const { data, error } = await db.from('stores').update({ settings }).eq('id', storeId)
    .eq('settings', JSON.stringify(current.settings)).select('id').maybeSingle();
  if (error || !data) return { error: 'Não foi possível guardar. Atualize a página e tente novamente.' };
  revalidatePath('/', 'layout');
  return { ok: 'Banner guardado.' };
}
