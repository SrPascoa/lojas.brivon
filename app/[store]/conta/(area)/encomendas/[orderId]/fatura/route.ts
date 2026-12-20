import { currentCustomer } from '@/lib/customer-auth';
import { invoicePdfRedirect } from '@/lib/invoicing';
import { UUID_RE } from '@/lib/painel';
import { getStoreBySlug } from '@/lib/stores';

// PDF da fatura para o cliente com conta (só das suas encomendas).
export async function GET(_request: Request, { params }: { params: Promise<{ store: string; orderId: string }> }) {
  const { store: slug, orderId } = await params;
  const store = await getStoreBySlug(slug);
  if (!store || !UUID_RE.test(orderId)) return new Response('Não encontrado', { status: 404 });
  const me = await currentCustomer(store.id);
  if (!me) return new Response('Sessão necessária', { status: 401 });
  const { data } = await me.db.rpc('my_order', { p_order_id: orderId });
  if (!data) return new Response('Não encontrado', { status: 404 });
  return invoicePdfRedirect(orderId);
}
