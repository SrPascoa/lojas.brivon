import { centsToDecimal, csvResponse, toCsv } from '@/lib/csv';
import { hasFeature } from '@/lib/plans';
import { can, formatDate, getStoreContext } from '@/lib/painel';

export async function GET(request: Request, { params }: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await params;
  const { db, store, role } = await getStoreContext(storeId);
  if (!can(role, 'orders')) return new Response('Sem permissão', { status: 403 });
  // Exportações CSV: só no plano Profissional (o resto vai para a página do plano).
  if (!(await hasFeature(storeId, 'csv_export'))) return Response.redirect(new URL(`/painel/${storeId}/plano`, request.url), 303);

  const [{ data: customers }, { data: stats }] = await Promise.all([
    db.from('customers').select('id, first_name, last_name, email, phone, nif, created_at')
      .eq('store_id', storeId).is('deleted_at', null).order('created_at', { ascending: false }).limit(5000),
    db.from('customer_stats').select('customer_id, orders, spent_cents, last_order_at').eq('store_id', storeId),
  ]);
  const statOf = new Map((stats ?? []).map((s) => [s.customer_id as string, s]));

  const rows = (customers ?? []).map((c) => {
    const s = statOf.get(c.id);
    return [
      c.first_name ?? '',
      c.last_name ?? '',
      c.email,
      c.phone ?? '',
      c.nif ?? '',
      s?.orders ?? 0,
      centsToDecimal(s?.spent_cents ?? 0),
      s?.last_order_at ? formatDate(s.last_order_at) : '',
      formatDate(c.created_at),
    ];
  });

  const csv = toCsv([
    'Nome', 'Apelido', 'E-mail', 'Telemóvel', 'NIF', 'Encomendas', 'Total gasto (EUR)', 'Última compra', 'Cliente desde',
  ], rows);
  const date = new Date().toISOString().slice(0, 10);
  return csvResponse(`clientes-${store.slug}-${date}.csv`, csv);
}
