import { centsToDecimal, csvResponse, toCsv } from '@/lib/csv';
import { hasFeature } from '@/lib/plans';
import { can, getStoreContext } from '@/lib/painel';

const HEADERS = [
  'sku', 'nome', 'slug', 'categoria', 'marca', 'estado', 'iva',
  'preco', 'promocao', 'opcoes', 'peso_g', 'stock', 'alerta_stock', 'descricao',
];

export async function GET(request: Request, { params }: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await params;
  const { db, store, role } = await getStoreContext(storeId);
  if (!can(role, 'catalog')) return new Response('Sem permissão', { status: 403 });

  const url = new URL(request.url);
  if (url.searchParams.get('modelo') === '1') {
    const sample = [
      ['CAM-AZ-M', 'Camisola Atlântico', 'camisola-atlantico', 'Malhas', 'Atelier', 'active', 'normal', '49,90', 'nao', 'Tamanho: M, Cor: Azul', 350, 12, 3, 'Camisola em algodão orgânico.'],
      ['CAM-AZ-L', 'Camisola Atlântico', 'camisola-atlantico', 'Malhas', 'Atelier', 'active', 'normal', '49,90', 'nao', 'Tamanho: L, Cor: Azul', 370, 8, 3, 'Camisola em algodão orgânico.'],
    ];
    return csvResponse('modelo-produtos-brivon.csv', toCsv(HEADERS, sample));
  }

  // Exportações CSV: só no plano Profissional (o resto vai para a página do plano).
  if (!(await hasFeature(storeId, 'csv_export'))) return Response.redirect(new URL(`/painel/${storeId}/plano`, request.url), 303);

  const { data } = await db.from('products')
    .select(`name, slug, brand, status, tax_class, description, categories (name),
      product_variants (sku, price_cents, compare_at_price_cents, options, weight_g, stock_on_hand, stock_reserved, low_stock_threshold, deleted_at)`)
    .eq('store_id', storeId).is('deleted_at', null).order('created_at', { ascending: false }).limit(5000);

  const rows: (string | number)[][] = [];
  for (const p of data ?? []) {
    const cat = (p.categories as unknown as { name: string } | null)?.name ?? '';
    const variants = (p.product_variants as {
      sku: string; price_cents: number; compare_at_price_cents: number | null; options: Record<string, string>;
      weight_g: number; stock_on_hand: number; stock_reserved: number; low_stock_threshold: number; deleted_at: string | null;
    }[]).filter((v) => !v.deleted_at);
    for (const v of variants) {
      const opts = Object.entries(v.options ?? {}).map(([k, val]) => `${k}: ${val}`).join(', ');
      rows.push([
        v.sku, p.name, p.slug, cat, p.brand ?? '', p.status, p.tax_class,
        centsToDecimal(v.price_cents), v.compare_at_price_cents ? 'sim' : 'nao',
        opts, v.weight_g, Math.max(0, v.stock_on_hand - v.stock_reserved), v.low_stock_threshold, p.description ?? '',
      ]);
    }
  }
  const date = new Date().toISOString().slice(0, 10);
  return csvResponse(`produtos-${store.slug}-${date}.csv`, toCsv(HEADERS, rows));
}
