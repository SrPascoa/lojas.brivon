import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { slugify, VERTICALS, type VerticalId } from './verticals';

/** Aparência, textos e categorias iniciais do ramo escolhido (a empresa muda tudo depois). */
export async function applyVerticalPreset(db: SupabaseClient, storeId: string, vertical: VerticalId, name: string): Promise<void> {
  const preset = VERTICALS[vertical];
  await db.from('stores').update({
    settings: { vertical, template: preset.template, palette: preset.palette, font: preset.font, image_aspect: preset.aspect, tagline: name },
  }).eq('id', storeId);
  if (preset.categories.length) {
    await db.from('categories').insert(preset.categories.map((c, i) => ({
      store_id: storeId, name: c, slug: slugify(c), position: (i + 1) * 10,
    })));
  }
}
