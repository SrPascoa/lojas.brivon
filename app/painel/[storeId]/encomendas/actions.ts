'use server';

import { after } from 'next/server';
import { sendOrderEmail } from '@/lib/email';
import { orderUrlFor } from '@/lib/payments';
import { revalidatePath } from 'next/cache';
import type { ActionState } from '@/lib/auth';
import { can, getStoreContext, NEXT_STATUS, str, UUID_RE } from '@/lib/painel';
import { createCttLabel, syncCttShipment, type CttServiceCode } from '@/lib/shipping/ctt';

// Estado, envios e notas. O trigger da BD valida a máquina de estados e regista o histórico
// (com quem fez a alteração); o RLS só deixa o owner, o admin e o gestor de encomendas.

const CARRIERS = ['ctt', 'dpd', 'gls', 'pickup', 'other'];
const TRACKING_URL: Record<string, (n: string) => string> = {
  ctt: (n) => `https://appserver.ctt.pt/CustomerArea/PublicArea_Detail?ObjectCodeInput=${encodeURIComponent(n)}`,
  dpd: (n) => `https://tracking.dpd.pt/?reference=${encodeURIComponent(n)}`,
  gls: (n) => `https://gls-group.com/PT/pt/seguimento-envios?match=${encodeURIComponent(n)}`,
};

function refresh(storeId: string) {
  revalidatePath(`/painel/${storeId}`, 'layout');
}

export async function changeStatus(storeId: string, orderId: string, to: string, _prev: ActionState): Promise<ActionState> {
  const { db } = await getStoreContext(storeId);
  const { data: order } = await db.from('orders').select('status').eq('id', orderId).eq('store_id', storeId).maybeSingle();
  if (!order) return { error: 'Encomenda não encontrada.' };
  if (!NEXT_STATUS[order.status]?.some((s) => s.to === to)) return { error: 'Essa mudança de estado não é permitida.' };

  const { data, error } = await db.from('orders').update({ status: to }).eq('id', orderId).eq('store_id', storeId).select('id');
  if (error?.code === 'P0003') return { error: 'Transição de estado inválida.' };
  if (error || !data?.length) return { error: 'Sem permissão para alterar esta encomenda.' };
  if (to === 'delivered') {
    await db.from('shipments').update({ status: 'delivered', delivered_at: new Date().toISOString() })
      .eq('order_id', orderId).eq('store_id', storeId).neq('status', 'delivered');
  }
  refresh(storeId);
  return { ok: 'Estado atualizado.' };
}

// Regista o envio e põe a encomenda em "Enviada" (passando por "Em preparação" se ainda estava paga).
export async function addShipment(storeId: string, orderId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const { db } = await getStoreContext(storeId);
  const carrier = str(form, 'carrier');
  const tracking = str(form, 'tracking_number').toUpperCase();
  if (!CARRIERS.includes(carrier)) return { error: 'Transportadora inválida.' };
  if (carrier !== 'pickup' && !tracking) return { error: 'Indique o número de seguimento.' };

  const { data: order } = await db.from('orders').select('status').eq('id', orderId).eq('store_id', storeId).maybeSingle();
  if (!order) return { error: 'Encomenda não encontrada.' };
  if (!['paid', 'processing'].includes(order.status)) return { error: 'Só é possível enviar encomendas pagas ou em preparação.' };

  const { error } = await db.from('shipments').insert({
    store_id: storeId, order_id: orderId, carrier, service: str(form, 'service') || null,
    tracking_number: tracking || null, tracking_url: tracking && TRACKING_URL[carrier] ? TRACKING_URL[carrier](tracking) : null,
    status: 'in_transit', shipped_at: new Date().toISOString(),
  });
  if (error) return { error: 'Sem permissão para registar envios.' };

  if (order.status === 'paid') await db.from('orders').update({ status: 'processing' }).eq('id', orderId);
  const { error: e2 } = await db.from('orders').update({ status: 'shipped' }).eq('id', orderId);
  if (e2) return { error: 'Envio registado, mas não foi possível mudar o estado.' };
  // O cliente recebe o e-mail "Encomenda enviada" com o número de seguimento.
  after(async () => sendOrderEmail(orderId, 'shipped', await orderUrlFor(orderId)));
  refresh(storeId);
  return { ok: 'Envio registado. A encomenda está agora "Enviada".' };
}

export async function saveStaffNote(storeId: string, orderId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const { db } = await getStoreContext(storeId);
  const note = str(form, 'staff_note').slice(0, 2000);
  const { data } = await db.from('orders').update({ staff_note: note || null }).eq('id', orderId).eq('store_id', storeId).select('id');
  if (!data?.length) return { error: 'Sem permissão.' };
  refresh(storeId);
  return { ok: 'Nota guardada.' };
}

export async function generateCttLabel(storeId: string, orderId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const { role } = await getStoreContext(storeId);
  if (!can(role, 'orders')) return { error: 'Sem permissão para gerar etiquetas.' };
  const service = (str(form, 'ctt_service') || '19h') as CttServiceCode;
  const weight = Number(str(form, 'weight_g')) || undefined;
  const res = await createCttLabel(storeId, orderId, service, weight);
  if (!res.ok) return { error: res.error };
  after(async () => sendOrderEmail(orderId, 'shipped', await orderUrlFor(orderId)));
  refresh(storeId);
  return {
    ok: `Etiqueta CTT ${res.trackingNumber} gerada${res.sandbox ? ' (modo de teste)' : ''}. Pode abrir o PDF em Envios abaixo.`,
  };
}

export async function refreshCttTracking(storeId: string, shipmentId: string, _prev: ActionState): Promise<ActionState> {
  if (!UUID_RE.test(shipmentId)) return { error: 'Envio inválido.' };
  const { db, role } = await getStoreContext(storeId);
  if (!can(role, 'orders')) return { error: 'Sem permissão.' };
  const { data: mine } = await db.from('shipments').select('id').eq('id', shipmentId).eq('store_id', storeId).maybeSingle();
  if (!mine) return { error: 'Envio não encontrado.' };
  const res = await syncCttShipment(shipmentId);
  refresh(storeId);
  return res.ok ? { ok: 'Seguimento atualizado.' } : { error: res.error ?? 'Não foi possível atualizar.' };
}
