import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';
import { isPlatformAdmin, requireUser } from './auth';
import { serverClient } from './supabase-server';
import type { StoreSettings } from './verticals';

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type StoreRole = 'owner' | 'admin' | 'orders_manager' | 'catalog_manager';
// 'support': admin da plataforma Brivon numa sessão de suporte (vê tudo, não altera nada).
export type PanelRole = StoreRole | 'support';
export type SupportSession = { reason: string; expires_at: string };
export type Permission = 'store' | 'catalog' | 'orders' | 'owner';

export type PanelStore = {
  id: string;
  name: string;
  slug: string;
  status: 'draft' | 'active' | 'suspended';
  logo_path: string | null;
  legal_name: string | null;
  nif: string | null;
  email: string | null;
  phone: string | null;
  address: Record<string, string>;
  tax_region: 'PT' | 'PT-20' | 'PT-30';
  oss_enabled: boolean;
  settings: StoreSettings;
  plan_code: string;
  billing_status: 'trial' | 'active' | 'past_due' | 'cancelled';
  trial_ends_at: string | null;
};

// O mesmo mapa que as funções private.can_* na base de dados (que é quem decide de facto).
const PERMISSIONS: Record<Permission, StoreRole[]> = {
  owner: ['owner'],
  store: ['owner', 'admin'],
  catalog: ['owner', 'admin', 'catalog_manager'],
  orders: ['owner', 'admin', 'orders_manager'],
};

export function can(role: PanelRole, permission: Permission): boolean {
  return role === 'support' || PERMISSIONS[permission].includes(role);
}

export const SUPPORT_READ_ONLY = 'Modo suporte da Brivon: só leitura. Nenhuma alteração foi feita.';

// Loja + papel do utilizador, partilhado por layout e páginas no mesmo pedido.
export const getStoreContext = cache(async (storeId: string) => {
  if (!UUID_RE.test(storeId)) notFound();
  const user = await requireUser(`/painel/${storeId}`);
  const db = await serverClient();
  const [{ data: store }, { data: member }] = await Promise.all([
    db.from('stores')
      .select('id, name, slug, status, logo_path, legal_name, nif, email, phone, address, tax_region, oss_enabled, settings, plan_code, billing_status, trial_ends_at')
      .eq('id', storeId).is('deleted_at', null).maybeSingle(),
    db.from('store_members').select('role').eq('store_id', storeId).eq('user_id', user.id).is('deleted_at', null).maybeSingle(),
  ]);
  if (!store) notFound();
  if (member) return { user, store: store as PanelStore, role: member.role as PanelRole, support: null, db };

  // A plataforma não gere o dia a dia das lojas: só as consulta numa sessão de suporte (motivo + prazo),
  // e a base de dados só lhe mostra os dados em transações só de leitura. Por isso, no painel, as funções de
  // leitura (store_dashboard, store_finance…) chamam-se com db.rpc(..., { get: true }).
  if (!(await isPlatformAdmin())) notFound();
  const { data: session } = await db.from('platform_support_sessions').select('reason, expires_at')
    .eq('store_id', storeId).eq('admin_user_id', user.id).is('ended_at', null).is('deleted_at', null)
    .gt('expires_at', new Date().toISOString()).order('started_at', { ascending: false }).limit(1).maybeSingle();
  if (!session) redirect(`/developer/empresas/${storeId}`);
  // Server actions nunca correm em modo suporte (algumas usam a chave de serviço ou APIs externas).
  if ((await headers()).has('next-action')) throw new Error(SUPPORT_READ_ONLY);
  return { user, store: store as PanelStore, role: 'support' as PanelRole, support: session as SupportSession, db };
});

// Para ações de escrita que não passam por getStoreContext: o admin da plataforma em modo suporte
// não é membro da loja e não pode alterar nada (a base de dados também o impede).
export async function isSupportOnly(storeId: string): Promise<boolean> {
  const user = await requireUser();
  const db = await serverClient();
  const { data } = await db.from('store_members').select('id')
    .eq('store_id', storeId).eq('user_id', user.id).is('deleted_at', null).limit(1);
  return !data?.length && (await isPlatformAdmin());
}

// Bloqueia páginas a quem não tem o papel certo (o RLS bloquearia os dados de qualquer forma).
export async function requirePermission(storeId: string, permission: Permission) {
  const ctx = await getStoreContext(storeId);
  if (!can(ctx.role, permission)) notFound();
  return ctx;
}

// "149,90" | "149.90" | "149" → 14990 cêntimos. null se inválido.
export function parseEuros(value: FormDataEntryValue | null): number | null {
  const s = String(value ?? '').trim().replace(/\s|€/g, '');
  if (!s) return null;
  const normalized = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s;
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  return Math.round(parseFloat(normalized) * 100);
}

export function centsToInput(cents: number | null | undefined): string {
  return cents == null ? '' : (cents / 100).toFixed(2).replace('.', ',');
}

export function slugify(text: string): string {
  return text
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
}

// "Tamanho: M, Cor: Azul Noite" ↔ {"Tamanho":"M","Cor":"Azul Noite"}
export function parseOptions(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of text.split(/[,;\n]/)) {
    const [k, ...rest] = part.split(':');
    const v = rest.join(':').trim();
    if (k?.trim() && v) out[k.trim()] = v;
  }
  return out;
}
export function optionsLabel(options: Record<string, string> | null | undefined): string {
  return Object.entries(options ?? {}).map(([k, v]) => `${k}: ${v}`).join(', ');
}

export function str(form: FormData, name: string): string {
  return String(form.get(name) ?? '').trim();
}

export const ORDER_STATUS: Record<string, { label: string; tone: string }> = {
  pending: { label: 'Pagamento pendente', tone: 'bg-amber-soft text-amber' },
  paid: { label: 'Paga', tone: 'bg-sky-50 text-sky-700' },
  processing: { label: 'Em preparação', tone: 'bg-violet-50 text-violet-700' },
  shipped: { label: 'Enviada', tone: 'bg-blue-50 text-blue-700' },
  delivered: { label: 'Entregue', tone: 'bg-emerald-soft text-emerald' },
  cancelled: { label: 'Cancelada', tone: 'bg-elevated text-muted' },
  refunded: { label: 'Reembolsada', tone: 'bg-red-50 text-red-700' },
};

// Transições que a equipa pode fazer no painel (o trigger da BD valida a máquina de estados).
// Reembolsos ficam para a integração de pagamentos (Fase 2): têm de devolver o dinheiro.
export const NEXT_STATUS: Record<string, { to: string; label: string }[]> = {
  pending: [{ to: 'paid', label: 'Marcar como paga' }, { to: 'cancelled', label: 'Cancelar encomenda' }],
  paid: [{ to: 'processing', label: 'Começar preparação' }],
  processing: [],
  shipped: [{ to: 'delivered', label: 'Marcar como entregue' }],
  delivered: [],
  cancelled: [],
  refunded: [],
};

export const PAYMENT_METHOD: Record<string, string> = {
  card: 'Cartão', apple_pay: 'Apple Pay', google_pay: 'Google Pay', mbway: 'MB WAY', multibanco: 'Multibanco',
};

export const PRODUCT_STATUS: Record<string, { label: string; tone: string }> = {
  active: { label: 'Ativo', tone: 'bg-emerald-soft text-emerald' },
  draft: { label: 'Rascunho', tone: 'bg-elevated text-muted' },
  archived: { label: 'Arquivado', tone: 'bg-amber-soft text-amber' },
};

export const TAX_CLASS: Record<string, string> = {
  normal: 'Normal (23%)', intermediate: 'Intermédia (13%)', reduced: 'Reduzida (6%)', exempt: 'Isento (0%)',
};

const dateFmt = new Intl.DateTimeFormat('pt-PT', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Europe/Lisbon' });
const dateTimeFmt = new Intl.DateTimeFormat('pt-PT', {
  day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Lisbon',
});
export const formatDate = (iso: string | null | undefined) => (iso ? dateFmt.format(new Date(iso)) : '—');
export const formatDateTime = (iso: string | null | undefined) => (iso ? dateTimeFmt.format(new Date(iso)) : '—');

export function timeAgo(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'agora';
  if (mins < 60) return `há ${mins} min`;
  const h = Math.round(mins / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? 'ontem' : `há ${d} dias`;
}

export const orderNumber = (n: number) => `#${String(n).padStart(5, '0')}`;
