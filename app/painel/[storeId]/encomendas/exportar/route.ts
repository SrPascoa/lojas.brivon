import { centsToDecimal, csvResponse, toCsv } from '@/lib/csv';
import { hasFeature } from '@/lib/plans';
import { can, formatDateTime, getStoreContext, ORDER_STATUS, orderNumber, PAYMENT_METHOD } from '@/lib/painel';

const FILTERS: Record<string, string[] | undefined> = {
  'por-tratar': ['paid', 'processing'],
  pending: ['pending'],
  shipped: ['shipped'],
  delivered: ['delivered'],
  cancelled: ['cancelled', 'refunded'],
};

export async function GET(request: Request, { params }: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await params;
  const { db, store, role } = await getStoreContext(storeId);
  if (!can(role, 'orders')) return new Response('Sem permissão', { status: 403 });
  // Exportações CSV: só no plano Profissional (o resto vai para a página do plano).
  if (!(await hasFeature(storeId, 'csv_export'))) return Response.redirect(new URL(`/painel/${storeId}/plano`, request.url), 303);

  const url = new URL(request.url);
  const statuses = FILTERS[url.searchParams.get('estado') ?? ''];

  let query = db.from('orders')
    .select(`number, placed_at, status, email, nif, subtotal_cents, discount_cents, shipping_cents, tax_cents, total_cents,
      coupon_code, invoice_number, shipping_address,
      customers (first_name, last_name), payments (method, status), order_items (quantity)`)
    .eq('store_id', storeId).is('deleted_at', null)
    .order('placed_at', { ascending: false }).limit(5000);
  if (statuses) query = query.in('status', statuses);

  const { data } = await query;
  const rows = (data ?? []).map((o) => {
    const c = o.customers as unknown as { first_name: string | null; last_name: string | null } | null;
    const addr = (o.shipping_address ?? {}) as Record<string, string>;
    const pay = (o.payments as { method: string; status: string }[])[0];
    const items = (o.order_items as { quantity: number }[]).reduce((s, i) => s + i.quantity, 0);
    return [
      orderNumber(o.number),
      formatDateTime(o.placed_at),
      ORDER_STATUS[o.status]?.label ?? o.status,
      [c?.first_name, c?.last_name].filter(Boolean).join(' ') || addr.name || '',
      o.email,
      o.nif ?? '',
      items,
      centsToDecimal(o.subtotal_cents),
      centsToDecimal(o.discount_cents),
      centsToDecimal(o.shipping_cents),
      centsToDecimal(o.tax_cents),
      centsToDecimal(o.total_cents),
      o.coupon_code ?? '',
      pay ? PAYMENT_METHOD[pay.method] ?? pay.method : '',
      o.invoice_number ?? '',
      addr.postal_code ?? '',
      addr.city ?? '',
      addr.country ?? 'PT',
    ];
  });

  const csv = toCsv([
    'Encomenda', 'Data', 'Estado', 'Cliente', 'E-mail', 'NIF', 'Artigos',
    'Subtotal (EUR)', 'Desconto (EUR)', 'Portes (EUR)', 'IVA (EUR)', 'Total (EUR)',
    'Cupão', 'Pagamento', 'Fatura', 'Código postal', 'Localidade', 'País',
  ], rows);
  const date = new Date().toISOString().slice(0, 10);
  return csvResponse(`encomendas-${store.slug}-${date}.csv`, csv);
}
