import { can, getStoreContext, UUID_RE } from '@/lib/painel';

export async function GET(_request: Request, { params }: {
  params: Promise<{ storeId: string; orderId: string; shipmentId: string }>;
}) {
  const { storeId, orderId, shipmentId } = await params;
  if (![storeId, orderId, shipmentId].every((id) => UUID_RE.test(id))) return new Response('Não encontrado', { status: 404 });
  const { db, role } = await getStoreContext(storeId);
  if (!can(role, 'orders')) return new Response('Sem permissão', { status: 403 });

  const { data: ship } = await db.from('shipments').select('id, tracking_number')
    .eq('id', shipmentId).eq('order_id', orderId).eq('store_id', storeId).is('deleted_at', null).maybeSingle();
  if (!ship) return new Response('Envio não encontrado', { status: 404 });

  const { data: label } = await db.rpc('shipment_get_label', { p_shipment_id: shipmentId }, { get: true });
  const parsed = label as { content_type: string; data_b64: string } | null;
  if (!parsed?.data_b64) return new Response('Etiqueta indisponível', { status: 404 });

  const bytes = Buffer.from(parsed.data_b64, 'base64');
  return new Response(bytes, {
    headers: {
      'Content-Type': parsed.content_type || 'application/pdf',
      'Content-Disposition': `inline; filename="etiqueta-${ship.tracking_number ?? shipmentId}.pdf"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
