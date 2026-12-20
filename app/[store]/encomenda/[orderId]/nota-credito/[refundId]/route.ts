import { creditNotePdfRedirect } from '@/lib/invoicing';
import { UUID_RE } from '@/lib/painel';
import { publicClient } from '@/lib/supabase';

export async function GET(request: Request, { params }: {
  params: Promise<{ store: string; orderId: string; refundId: string }>;
}) {
  const { orderId, refundId } = await params;
  const token = new URL(request.url).searchParams.get('t') ?? '';
  if (![orderId, refundId, token].every((id) => UUID_RE.test(id))) return new Response('Não encontrado', { status: 404 });
  const db = publicClient();
  if (!db) return new Response('Indisponível', { status: 503 });
  const { data } = await db.rpc('order_returns', { p_order_id: orderId, p_token: token });
  const refunds = ((data as { refunds?: { id: string }[] } | null)?.refunds ?? []);
  if (!refunds.some((r) => r.id === refundId)) return new Response('Não encontrado', { status: 404 });
  return creditNotePdfRedirect(refundId);
}
