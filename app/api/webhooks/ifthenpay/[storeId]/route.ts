import { timingSafeEqual } from 'node:crypto';
import { getIntegration } from '@/lib/integrations';
import { UUID_RE } from '@/lib/painel';
import { confirmPayment, finishEvent, orderUrlFor, recordEvent } from '@/lib/payments';
import { adminClient } from '@/lib/supabase-server';

// Callback da ifthenpay (MB WAY e Multibanco). URL a configurar no backoffice ifthenpay:
//   https://<site>/api/webhooks/ifthenpay/<storeId>?oid=[ID]&tid=[REQUEST_ID]&val=[AMOUNT]&apk=[ANTI_PHISHING_KEY]&ref=[REFERENCE]
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export async function GET(request: Request, { params }: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await params;
  if (!UUID_RE.test(storeId)) return new Response('Loja inválida', { status: 404 });
  const q = new URL(request.url).searchParams;
  const apk = q.get('apk') ?? '';
  const tid = q.get('tid') ?? '';
  const ref = (q.get('ref') ?? '').replace(/\s/g, '');
  const val = q.get('val') ?? '';

  const itp = await getIntegration(storeId, 'ifthenpay');
  const expected = itp?.secrets.anti_phishing_key ?? '';
  if (!expected || !same(apk, expected)) return new Response('Chave anti-phishing inválida', { status: 403 });
  if (!tid && !ref) return new Response('Pedido incompleto', { status: 400 });

  const eventRow = await recordEvent('ifthenpay', tid || `ref-${ref}`, storeId, ref ? 'multibanco.paid' : 'mbway.paid', { oid: q.get('oid'), tid, ref, val });
  if (!eventRow) return new Response('OK'); // já processado

  try {
    let query = adminClient().from('payments').select('id, order_id').eq('store_id', storeId).eq('provider', 'ifthenpay');
    query = tid ? query.or(`provider_payment_id.eq.${tid.replace(/[^\w-]/g, '')}${ref ? `,mb_reference.eq.${ref.replace(/\D/g, '')}` : ''}`) : query.eq('mb_reference', ref);
    const { data: payment } = await query.order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (!payment) throw new Error(`Pagamento não encontrado (tid=${tid}, ref=${ref})`);
    const cents = Math.round(parseFloat(val.replace(',', '.')) * 100);
    await confirmPayment(payment.id, Number.isFinite(cents) ? cents : null, tid || ref, await orderUrlFor(payment.order_id));
    await finishEvent(eventRow);
    return new Response('OK');
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await finishEvent(eventRow, message);
    console.error('[webhook ifthenpay]', message);
    return new Response('Erro a processar', { status: 500 });
  }
}
