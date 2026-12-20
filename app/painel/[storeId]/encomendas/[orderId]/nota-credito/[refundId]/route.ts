import { creditNotePdfRedirect } from '@/lib/invoicing';
import { can, getStoreContext, UUID_RE } from '@/lib/painel';

export async function GET(_request: Request, { params }: {
  params: Promise<{ storeId: string; orderId: string; refundId: string }>;
}) {
  const { storeId, orderId, refundId } = await params;
  if (![storeId, orderId, refundId].every((id) => UUID_RE.test(id))) return new Response('Não encontrado', { status: 404 });
  const { db, role } = await getStoreContext(storeId);
  if (!can(role, 'orders')) return new Response('Sem permissão', { status: 403 });
  const { data } = await db.from('refunds').select('id').eq('id', refundId).eq('order_id', orderId).eq('store_id', storeId).maybeSingle();
  if (!data) return new Response('Não encontrado', { status: 404 });
  return creditNotePdfRedirect(refundId);
}
