'use server';

import { revalidatePath } from 'next/cache';
import type { ActionState } from '@/lib/auth';
import { getStoreContext, parseEuros, str } from '@/lib/painel';

// Portes e IVA: só owner/admin (RLS).

const CARRIERS = ['ctt', 'dpd', 'gls', 'pickup', 'other'];
const refresh = (storeId: string) => revalidatePath(`/painel/${storeId}/envios`);

export async function addRate(storeId: string, zoneId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const { db } = await getStoreContext(storeId);
  const name = str(form, 'name');
  const carrier = str(form, 'carrier');
  const price = parseEuros(form.get('price'));
  const freeOver = str(form, 'free_over') ? parseEuros(form.get('free_over')) : null;
  const minDays = str(form, 'min_days') ? Number(str(form, 'min_days')) : null;
  const maxDays = str(form, 'max_days') ? Number(str(form, 'max_days')) : null;
  const maxWeightKg = str(form, 'max_weight_kg') ? Number(str(form, 'max_weight_kg').replace(',', '.')) : null;
  if (!name) return { error: 'Indique o nome que o cliente vê (ex.: CTT Expresso 24h).' };
  if (!CARRIERS.includes(carrier)) return { error: 'Transportadora inválida.' };
  if (price == null) return { error: 'Preço inválido.' };
  if (str(form, 'free_over') && freeOver == null) return { error: '"Grátis a partir de" inválido.' };
  if (minDays != null && maxDays != null && maxDays < minDays) return { error: 'O prazo máximo tem de ser ≥ ao mínimo.' };

  const { error } = await db.from('shipping_rates').insert({
    store_id: storeId, zone_id: zoneId, name, carrier, service: str(form, 'service') || carrier,
    is_pickup: carrier === 'pickup' || form.get('is_pickup') === 'on',
    price_cents: price, free_over_cents: freeOver, min_days: minDays, max_days: maxDays,
    max_weight_g: maxWeightKg ? Math.round(maxWeightKg * 1000) : null,
  });
  if (error) return { error: error.code === '42501' ? 'Sem permissão.' : 'Não foi possível adicionar a tarifa.' };
  refresh(storeId);
  return { ok: 'Tarifa adicionada.' };
}

export async function toggleRate(storeId: string, rateId: string, active: boolean): Promise<void> {
  const { db } = await getStoreContext(storeId);
  await db.from('shipping_rates').update({ is_active: active }).eq('id', rateId).eq('store_id', storeId);
  refresh(storeId);
}

export async function deleteRate(storeId: string, rateId: string): Promise<void> {
  const { db } = await getStoreContext(storeId);
  await db.from('shipping_rates').update({ deleted_at: new Date().toISOString(), is_active: false }).eq('id', rateId).eq('store_id', storeId);
  refresh(storeId);
}

export async function toggleZone(storeId: string, zoneId: string, active: boolean): Promise<void> {
  const { db } = await getStoreContext(storeId);
  await db.from('shipping_zones').update({ is_active: active }).eq('id', zoneId).eq('store_id', storeId);
  refresh(storeId);
}

export async function updateTaxSettings(storeId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const { db } = await getStoreContext(storeId);
  const tax_region = str(form, 'tax_region');
  if (!['PT', 'PT-20', 'PT-30'].includes(tax_region)) return { error: 'Região inválida.' };
  const { data } = await db.from('stores').update({ tax_region, oss_enabled: form.get('oss_enabled') === 'on' }).eq('id', storeId).select('id');
  if (!data?.length) return { error: 'Sem permissão.' };
  refresh(storeId);
  return { ok: 'Definições de IVA guardadas.' };
}

export async function addTaxOverride(storeId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const { db } = await getStoreContext(storeId);
  const region = str(form, 'region').toUpperCase();
  const tax_class = str(form, 'tax_class');
  const pct = Number(str(form, 'rate').replace(',', '.'));
  if (!/^[A-Z]{2}(-[0-9]{2})?$/.test(region)) return { error: 'Região/país inválido (ex.: ES, DE, PT-30).' };
  if (!['normal', 'intermediate', 'reduced', 'exempt'].includes(tax_class)) return { error: 'Classe inválida.' };
  if (!(pct >= 0 && pct <= 100)) return { error: 'Taxa entre 0 e 100%.' };
  const { error } = await db.from('tax_rates').insert({
    store_id: storeId, region, tax_class, rate_bp: Math.round(pct * 100), valid_from: str(form, 'valid_from') || undefined,
  });
  if (error?.code === '23505') return { error: 'Já existe uma taxa para essa região, classe e data.' };
  if (error) return { error: 'Não foi possível guardar a taxa.' };
  refresh(storeId);
  return { ok: 'Taxa acrescentada.' };
}

export async function deleteTaxOverride(storeId: string, taxId: string): Promise<void> {
  const { db } = await getStoreContext(storeId);
  await db.from('tax_rates').update({ deleted_at: new Date().toISOString() }).eq('id', taxId).eq('store_id', storeId);
  refresh(storeId);
}
