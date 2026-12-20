'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import type { ActionState } from '@/lib/auth';
import { billingConfigured, changeSubscriptionPlan, liveSubscriptionId, portalUrl, startCheckout } from '@/lib/billing';
import { can, formatDate, getStoreContext, UUID_RE } from '@/lib/painel';
import { listPlans } from '@/lib/plans';
import { bankDetails, notifyProof, notifyRequest, type Transfer } from '@/lib/transfers';

// Subscrever / mudar de plano / gerir pagamento. Só owner e administradores.

async function context(storeId: string) {
  const ctx = await getStoreContext(storeId);
  if (!can(ctx.role, 'store') || ctx.role === 'support') throw new Error('Sem permissão.');
  return ctx;
}

export async function choosePlan(storeId: string, planCode: string, _prev: ActionState): Promise<ActionState> {
  const { db, user } = await context(storeId);
  const plan = (await listPlans()).find((p) => p.code === planCode);
  if (!plan) return { error: 'Plano desconhecido.' };
  if (!billingConfigured()) return { error: 'Os pagamentos online da Brivon ainda não estão ativos. Contacte a equipa Brivon para subscrever.' };

  const { data: sub } = await db.from('platform_subscriptions').select('stripe_status, paid_until').eq('store_id', storeId).maybeSingle();
  if (sub?.paid_until && new Date(sub.paid_until) > new Date()) {
    return { error: `O plano está pago por transferência até ${formatDate(sub.paid_until)}. Para mudar antes disso, contacte a Brivon.` };
  }
  // Com uma cobrança por regularizar, o caminho é atualizar o método de pagamento, não subscrever outra vez.
  if (['past_due', 'unpaid', 'incomplete'].includes(sub?.stripe_status ?? '')) {
    return { error: 'Há um pagamento por regularizar. Atualize o cartão ou o débito direto em "Pagamento e faturas" antes de mudar de plano.' };
  }

  // Descer de plano não pode deixar a loja acima dos limites (o catálogo e a equipa ficariam bloqueados).
  const [{ count: products }, { count: members }] = await Promise.all([
    db.from('products').select('id', { count: 'exact', head: true }).eq('store_id', storeId).is('deleted_at', null),
    db.from('store_members').select('id', { count: 'exact', head: true }).eq('store_id', storeId).is('deleted_at', null),
  ]);
  if (plan.max_products != null && (products ?? 0) > plan.max_products) {
    return { error: `O plano ${plan.name} permite até ${plan.max_products} produtos e a loja tem ${products}. Arquive ou apague produtos primeiro.` };
  }
  if (plan.max_members != null && (members ?? 0) > plan.max_members) {
    return { error: `O plano ${plan.name} permite até ${plan.max_members} membros e a equipa tem ${members}. Remova membros primeiro.` };
  }

  let url: string;
  try {
    if (await liveSubscriptionId(storeId)) {
      await changeSubscriptionPlan(storeId, plan.code);
      revalidatePath(`/painel/${storeId}`, 'layout');
      return { ok: `Plano alterado para ${plan.name}.` };
    }
    url = await startCheckout(storeId, plan.code, user.email ?? '');
  } catch (err) {
    console.error('[planos]', err instanceof Error ? err.message : err);
    return { error: 'Não foi possível contactar o serviço de pagamentos. Tente daqui a pouco.' };
  }
  redirect(url);
}

export async function openBillingPortal(storeId: string): Promise<void> {
  await context(storeId);
  let url: string;
  try {
    url = await portalUrl(storeId);
  } catch {
    redirect(`/painel/${storeId}/plano?erro=portal`);
  }
  redirect(url);
}

// ---------------------------------------------------------------------------- Transferência bancária (anual)
const PROOF_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' };
const PROOF_MAX = 4 * 1024 * 1024; // o Netlify recusa pedidos maiores

export async function requestTransfer(storeId: string, planCode: string, _prev: ActionState): Promise<ActionState> {
  const { db } = await context(storeId);
  if (!bankDetails()) return { error: 'O pagamento por transferência ainda não está disponível. Contacte a equipa Brivon.' };
  const { data: before } = await db.from('platform_transfers').select('id').eq('store_id', storeId).eq('status', 'pending').maybeSingle();
  const { data, error } = await db.rpc('store_transfer_request', { p_store_id: storeId, p_plan_code: planCode });
  if (error) return { error: error.code === 'PT001' ? error.message : 'Não foi possível criar o pedido. Tente de novo.' };
  const transfer = data as Transfer;
  if (before?.id !== transfer.id) after(() => notifyRequest(transfer)); // repetir o pedido não repete os e-mails
  revalidatePath(`/painel/${storeId}`, 'layout');
  return { ok: `Pedido ${transfer.reference} criado. Os dados para pagar estão no topo da página.` };
}

export async function uploadTransferProof(storeId: string, transferId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const { db } = await context(storeId);
  if (!UUID_RE.test(transferId)) return { error: 'Pedido inválido.' };
  const file = form.get('proof');
  if (!(file instanceof File) || !file.size) return { error: 'Escolha o comprovativo (PDF ou imagem).' };
  const ext = PROOF_TYPES[file.type];
  if (!ext) return { error: 'O comprovativo tem de ser PDF, JPG, PNG ou WebP.' };
  if (file.size > PROOF_MAX) return { error: 'O ficheiro é demasiado grande (máx. 4 MB).' };

  const path = `${storeId}/${transferId}-${Date.now()}.${ext}`;
  const up = await db.storage.from('payment-proofs').upload(path, file, { contentType: file.type });
  if (up.error) return { error: 'Não foi possível enviar o comprovativo. Tente de novo.' };
  const { data, error } = await db.rpc('store_transfer_register_proof', { p_transfer_id: transferId, p_path: path });
  if (error) return { error: error.code === 'PT001' ? error.message : 'Não foi possível registar o comprovativo.' };
  after(() => notifyProof(data as Transfer));
  revalidatePath(`/painel/${storeId}`, 'layout');
  return { ok: 'Comprovativo recebido.' };
}
