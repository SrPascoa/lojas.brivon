import { invoicePdfRedirect } from '@/lib/invoicing';
import { UUID_RE } from '@/lib/painel';
import { getStoreBySlug } from '@/lib/stores';
import { adminClient } from '@/lib/supabase-server';

// PDF da fatura pelo link privado da encomenda (?t=token), o mesmo do e-mail de confirmação.
export async function GET(request: Request, { params }: { params: Promise<{ store: string; orderId: string }> }) {
  const { store: slug, orderId } = await params;
  const t = new URL(request.url).searchParams.get('t') ?? '';
  const store = await getStoreBySlug(slug);
  if (!store || !UUID_RE.test(orderId) || !UUID_RE.test(t)) return new Response('Não encontrado', { status: 404 });
  const { data } = await adminClient().from('orders').select('id')
    .eq('id', orderId).eq('store_id', store.id).eq('access_token', t).is('deleted_at', null).maybeSingle();
  if (!data) return new Response('Não encontrado', { status: 404 });
  return invoicePdfRedirect(orderId);
}
