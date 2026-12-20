import { invoicePdfRedirect } from '@/lib/invoicing';
import { can, getStoreContext, UUID_RE } from '@/lib/painel';

// PDF da fatura para a equipa (link gerado no programa de faturação a cada pedido).
export async function GET(_request: Request, { params }: { params: Promise<{ storeId: string; orderId: string }> }) {
  const { storeId, orderId } = await params;
  if (!UUID_RE.test(storeId) || !UUID_RE.test(orderId)) return new Response('Não encontrado', { status: 404 });
  const { db, role } = await getStoreContext(storeId);
  if (!can(role, 'orders')) return new Response('Sem permissão', { status: 403 });
  const { data } = await db.from('orders').select('id').eq('id', orderId).eq('store_id', storeId).maybeSingle();
  if (!data) return new Response('Não encontrado', { status: 404 });
  return invoicePdfRedirect(orderId);
}
