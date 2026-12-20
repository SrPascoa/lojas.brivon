'use server';

import { after } from 'next/server';
import { revalidatePath } from 'next/cache';
import type { ActionState } from '@/lib/auth';
import { issueCreditNote } from '@/lib/invoicing';
import { sendReturnEmail } from '@/lib/notify';
import { getStoreContext, parseEuros, str, UUID_RE } from '@/lib/painel';
import { orderUrlFor } from '@/lib/payments';
import { executeRefund, pendingTicket, type RefundTicket } from '@/lib/payments/refunds';

// Reembolsos e devoluções no painel. As funções da BD verificam a permissão (gestão de
// encomendas) e os valores; o servidor só fala com o fornecedor de pagamentos.

function refresh(storeId: string) {
  revalidatePath(`/painel/${storeId}`, 'layout');
}
const friendly = (e: { code?: string; message: string } | null, fallback: string) =>
  e?.code === 'PT001' ? e.message : e?.code === '42501' ? 'Sem permissão.' : fallback;

export async function refundOrder(storeId: string, orderId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const { db } = await getStoreContext(storeId);
  const amount = parseEuros(form.get('amount'));
  if (!amount) return { error: 'Indique o valor a reembolsar (ex.: 29,90).' };
  const returnId = str(form, 'return_id');
  const { data, error } = await db.rpc('refund_begin', {
    p_order_id: orderId, p_amount_cents: amount, p_reason: str(form, 'reason'),
    p_return_id: UUID_RE.test(returnId) ? returnId : null,
    p_restock: form.get('restock') === 'on', p_manual: form.get('manual') === 'on',
  });
  if (error) return { error: friendly(error, 'Não foi possível iniciar o reembolso.') };
  const result = await executeRefund(storeId, data as RefundTicket);
  refresh(storeId);
  if (!result.ok) return { error: result.error };
  return { ok: form.get('manual') === 'on' ? 'Reembolso registado como feito à mão.' : 'Reembolso feito. O cliente foi avisado por e-mail.' };
}

/** Conclui um reembolso que ficou pendente (erro de rede a meio). */
export async function finishPendingRefund(storeId: string, refundId: string, _prev: ActionState): Promise<ActionState> {
  const { db } = await getStoreContext(storeId);
  // A leitura pelo cliente do utilizador confirma que o reembolso é desta loja e que tem permissão (RLS).
  const { data: mine } = await db.from('refunds').select('id').eq('id', refundId).eq('store_id', storeId).maybeSingle();
  if (!mine) return { error: 'Reembolso não encontrado.' };
  const ticket = await pendingTicket(refundId);
  if (!ticket) return { error: 'Este reembolso já não está pendente.' };
  const result = await executeRefund(storeId, ticket);
  refresh(storeId);
  return result.ok ? { ok: 'Reembolso concluído.' } : { error: result.error };
}

export async function decideReturn(storeId: string, returnId: string, approve: boolean, _prev: ActionState, form: FormData): Promise<ActionState> {
  const { db } = await getStoreContext(storeId);
  const { error } = await db.rpc('return_decide', { p_return_id: returnId, p_approve: approve, p_reply: str(form, 'reply') });
  if (error) return { error: friendly(error, 'Não foi possível guardar a decisão.') };
  const { data } = await db.from('return_requests').select('order_id').eq('id', returnId).single();
  if (data) after(async () => sendReturnEmail(returnId, approve ? 'approved' : 'rejected', await orderUrlFor(data.order_id)));
  refresh(storeId);
  return { ok: approve ? 'Devolução aprovada. O cliente recebeu as instruções.' : 'Pedido recusado. O cliente foi avisado.' };
}

export async function receiveReturn(storeId: string, returnId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const { db } = await getStoreContext(storeId);
  const { error } = await db.rpc('return_receive', { p_return_id: returnId, p_restock: form.get('restock') === 'on' });
  if (error) return { error: friendly(error, 'Não foi possível registar a receção.') };
  const { data } = await db.from('return_requests').select('order_id').eq('id', returnId).single();
  if (data) after(async () => sendReturnEmail(returnId, 'received', await orderUrlFor(data.order_id)));
  refresh(storeId);
  return { ok: 'Devolução recebida. Pode agora reembolsar.' };
}

export async function retryCreditNote(storeId: string, refundId: string, _prev: ActionState): Promise<ActionState> {
  const { db } = await getStoreContext(storeId);
  const { data: mine } = await db.from('refunds').select('id').eq('id', refundId).eq('store_id', storeId).maybeSingle();
  if (!mine) return { error: 'Reembolso não encontrado.' };
  const res = await issueCreditNote(refundId, true);
  refresh(storeId);
  if ('skipped' in res) return { error: 'A nota de crédito já está emitida ou a fatura original não existe.' };
  return res.ok ? { ok: `Nota de crédito ${res.number} emitida.` } : { error: res.error };
}
