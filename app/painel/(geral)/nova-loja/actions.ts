'use server';

import { redirect } from 'next/navigation';
import { requireUser, type ActionState } from '@/lib/auth';
import { RECOMMENDED_PLAN } from '@/lib/plans';
import { applyVerticalPreset } from '@/lib/store-setup';
import { serverClient } from '@/lib/supabase-server';
import { STORE_SLUG_RE } from '@/lib/tenant';
import { VERTICALS, type VerticalId } from '@/lib/verticals';

// A pessoa (com e-mail confirmado) cria a sua loja: fica owner, em rascunho e em experiência grátis.
export async function createOwnStore(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireUser('/painel/nova-loja');
  const name = String(form.get('name') ?? '').trim();
  const slug = String(form.get('slug') ?? '').trim();
  const vertical = String(form.get('vertical') ?? '') as VerticalId;
  if (!name || name.length > 120) return { error: 'O nome é obrigatório (máx. 120 caracteres).' };
  if (!STORE_SLUG_RE.test(slug)) return { error: 'Link inválido: letras, números e hífens (3 a 63 caracteres).' };
  if (!(vertical in VERTICALS)) return { error: 'Escolha o ramo de atividade.' };

  const db = await serverClient();
  const { data: storeId, error } = await db.rpc('self_service_create_store', { p_name: name, p_slug: slug, p_plan_code: RECOMMENDED_PLAN });
  if (error?.code === '23505') return { error: 'Esse link já está a ser usado. Escolha outro.' };
  if (error?.code === '23514') return { error: 'Esse link é reservado. Escolha outro.' };
  if (error?.code === 'PT001') return { error: error.message };
  if (error || !storeId) return { error: 'Não foi possível criar a loja.' };

  await applyVerticalPreset(db, storeId as string, vertical, name);
  // Os dados do registo já não são precisos.
  await db.auth.updateUser({ data: { pending_store: null } });
  redirect(`/painel/${storeId}?bem-vindo=1`);
}
