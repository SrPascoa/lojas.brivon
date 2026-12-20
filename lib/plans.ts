import { cache } from 'react';
import { publicClient } from './supabase';

// Planos Brivon (Essencial / Crescimento / Profissional). Os valores vivem em platform_plans:
// mudar preços, limites ou funcionalidades é só editar a tabela. DEFAULT_PLANS é o modo demo (sem Supabase).

export type Feature =
  | 'custom_domain' | 'invoicing' | 'ctt' | 'abandoned_cart' | 'gift_cards' | 'marketing_pixels' | 'csv_export' | 'priority_support';

export const FEATURES: Record<Feature, { label: string; hint: string }> = {
  custom_domain: { label: 'Domínio próprio', hint: 'A loja em www.aminhaloja.pt' },
  invoicing: { label: 'Faturação automática', hint: 'Moloni ou InvoiceXpress: fatura-recibo emitida sozinha' },
  ctt: { label: 'Etiquetas CTT', hint: 'Etiquetas e seguimento sem sair do painel' },
  abandoned_cart: { label: 'Recuperação de carrinhos', hint: 'Lembretes automáticos por e-mail' },
  gift_cards: { label: 'Cartões-oferta', hint: 'Venda e ofereça saldo na loja' },
  marketing_pixels: { label: 'Google Analytics, Ads e Meta Pixel', hint: 'Medição de campanhas com consentimento' },
  csv_export: { label: 'Exportações CSV', hint: 'Encomendas, clientes e produtos em folha de cálculo' },
  priority_support: { label: 'Suporte prioritário', hint: 'Resposta no próprio dia útil' },
};

export type Plan = {
  code: string;
  name: string;
  tagline: string | null;
  monthly_cents: number;
  max_products: number | null;
  max_members: number | null;
  features: Feature[];
  position: number;
};

export const TRIAL_DAYS = 14;
/** Nos últimos dias da experiência o painel pede para escolher um plano (antes disso não incomoda). */
export const TRIAL_REMINDER_DAYS = 5;
/** Transferência bancária: 12 meses pelo preço de 10 (o valor a pagar é calculado na BD, store_transfer_request). */
export const ANNUAL_PAID_MONTHS = 10;

const GROWTH: Feature[] = ['custom_domain', 'invoicing', 'ctt', 'abandoned_cart', 'gift_cards', 'marketing_pixels'];
export const DEFAULT_PLANS: Plan[] = [
  { code: 'essencial', name: 'Essencial', tagline: 'Para começar a vender online', monthly_cents: 2900, max_products: 100, max_members: 2, features: [], position: 10 },
  { code: 'crescimento', name: 'Crescimento', tagline: 'Para lojas que querem crescer', monthly_cents: 7900, max_products: 1000, max_members: 5, features: GROWTH, position: 20 },
  { code: 'profissional', name: 'Profissional', tagline: 'Para operações sem limites', monthly_cents: 19900, max_products: null, max_members: null, features: [...GROWTH, 'csv_export', 'priority_support'], position: 30 },
];
export const RECOMMENDED_PLAN = 'crescimento';

export const listPlans = cache(async (): Promise<Plan[]> => {
  const db = publicClient();
  if (!db) return DEFAULT_PLANS;
  const { data } = await db.from('platform_plans')
    .select('code, name, tagline, monthly_cents, max_products, max_members, features, position')
    .is('deleted_at', null).order('position');
  return (data?.length ? data : DEFAULT_PLANS) as Plan[];
});

/** O plano mais barato que inclui a funcionalidade (para "disponível a partir do plano X"). */
export function minPlanFor(feature: Feature, plans: Plan[]): Plan | undefined {
  return [...plans].sort((a, b) => a.position - b.position).find((p) => p.features.includes(feature));
}

export type StoreAccess = { open: boolean; plan_code: string; plan_name: string; features: Feature[] };

const ALL_ACCESS: StoreAccess = { open: true, plan_code: 'profissional', plan_name: 'Profissional', features: Object.keys(FEATURES) as Feature[] };

/** Loja aberta (pagamento em dia ou experiência a decorrer) e funcionalidades do plano. */
export const getStoreAccess = cache(async (storeId: string): Promise<StoreAccess> => {
  const db = publicClient();
  if (!db) return ALL_ACCESS;
  const { data, error } = await db.rpc('store_access', { p_store_id: storeId });
  // Falha a ler (rede): não fecha a loja nem retira funcionalidades por engano.
  if (error || !data) return ALL_ACCESS;
  return data as StoreAccess;
});

export async function hasFeature(storeId: string, feature: Feature): Promise<boolean> {
  return (await getStoreAccess(storeId)).features.includes(feature);
}

/** Mensagem para ações bloqueadas pelo plano. */
export async function featureLockedMessage(feature: Feature): Promise<string> {
  const plan = minPlanFor(feature, await listPlans());
  return `${FEATURES[feature].label}: disponível a partir do plano ${plan?.name ?? 'Crescimento'}. Mude de plano em Plano e faturação.`;
}
