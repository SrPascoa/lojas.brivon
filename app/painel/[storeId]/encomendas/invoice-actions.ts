'use server';

import { revalidatePath } from 'next/cache';
import type { ActionState } from '@/lib/auth';
import { issueInvoice } from '@/lib/invoicing';
import { can, getStoreContext, UUID_RE } from '@/lib/painel';

// Emitir (ou repetir depois de uma falha) a fatura no programa de faturação da loja.
export async function issueOrderInvoice(storeId: string, orderId: string, _prev: ActionState): Promise<ActionState> {
  if (!UUID_RE.test(storeId) || !UUID_RE.test(orderId)) return { error: 'Encomenda inválida.' };
  const { db, role } = await getStoreContext(storeId);
  if (!can(role, 'orders')) return { error: 'Sem permissão.' };
  // Confirma (com o RLS da equipa) que a encomenda é desta loja antes de usar a chave de serviço.
  const { data: order } = await db.from('orders').select('id').eq('id', orderId).eq('store_id', storeId).maybeSingle();
  if (!order) return { error: 'Encomenda não encontrada.' };

  const res = await issueInvoice(orderId, true);
  revalidatePath(`/painel/${storeId}/encomendas/${orderId}`);
  if ('skipped' in res) return { error: 'Sem programa de faturação ligado, ou a encomenda ainda não está paga.' };
  return res.ok ? { ok: `Fatura ${res.number} emitida.` } : { error: res.error };
}
