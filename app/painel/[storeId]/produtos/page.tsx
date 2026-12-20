import { Download, Plus } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { Badge, Card, EmptyState, LinkButton, PageHeader, SearchBox, Tabs, table } from '@/components/painel/ui';
import { formatPrice } from '@/lib/format';
import { PRODUCT_STATUS, requirePermission } from '@/lib/painel';
import { assetUrl } from '@/lib/supabase';
import { ImportCsvBox } from './import-csv';

type Row = {
  id: string; name: string; status: string; brand: string | null;
  categories: { name: string } | null;
  product_variants: { price_cents: number; stock_on_hand: number; stock_reserved: number; low_stock_threshold: number; is_active: boolean; deleted_at: string | null }[];
  product_images: { storage_path: string; position: number; deleted_at: string | null }[];
};

export default async function ProductsPage({ params, searchParams }: {
  params: Promise<{ storeId: string }>; searchParams: Promise<{ estado?: string; q?: string; filtro?: string; categoria?: string }>;
}) {
  const { storeId } = await params;
  const { estado = 'todos', q = '', filtro, categoria } = await searchParams;
  const { db } = await requirePermission(storeId, 'catalog');
  const base = `/painel/${storeId}/produtos`;

  let query = db.from('products')
    .select(`id, name, status, brand, categories (name),
      product_variants (price_cents, stock_on_hand, stock_reserved, low_stock_threshold, is_active, deleted_at),
      product_images (storage_path, position, deleted_at)`)
    .eq('store_id', storeId).is('deleted_at', null).order('created_at', { ascending: false }).limit(200);
  if (['active', 'draft', 'archived'].includes(estado)) query = query.eq('status', estado);
  if (q) query = query.ilike('name', `%${q.replace(/[%_]/g, '')}%`);
  if (categoria) query = query.eq('category_id', categoria);

  const [{ data }, { data: categories }] = await Promise.all([
    query,
    db.from('categories').select('id, name').eq('store_id', storeId).is('deleted_at', null).order('position'),
  ]);

  let rows = ((data ?? []) as unknown as Row[]).map((p) => {
    const variants = p.product_variants.filter((v) => !v.deleted_at);
    const prices = variants.map((v) => v.price_cents);
    const available = variants.reduce((s, v) => s + Math.max(0, v.stock_on_hand - v.stock_reserved), 0);
    const low = variants.some((v) => v.is_active && v.stock_on_hand - v.stock_reserved <= v.low_stock_threshold);
    const image = p.product_images.filter((i) => !i.deleted_at).sort((a, b) => a.position - b.position)[0];
    return { ...p, variants: variants.length, min: Math.min(...prices), max: Math.max(...prices), available, low, image };
  });
  if (filtro === 'stock-baixo') rows = rows.filter((r) => r.low);

  const tab = (value: string, label: string) => ({
    href: `${base}?estado=${value}${q ? `&q=${encodeURIComponent(q)}` : ''}`, label, active: estado === value && !filtro,
  });

  return (
    <>
      <PageHeader
        title="Produtos"
        subtitle={`${rows.length} ${rows.length === 1 ? 'produto' : 'produtos'}`}
        actions={<>
          <LinkButton href={`${base}/exportar`} variant="secondary"><Download className="size-4" /> Exportar CSV</LinkButton>
          <LinkButton href={`${base}/categorias`} variant="secondary">Categorias</LinkButton>
          <LinkButton href={`${base}/novo`} variant="brand"><Plus className="size-4" /> Novo produto</LinkButton>
        </>}
      />
      <ImportCsvBox storeId={storeId} />
      <div className="flex flex-wrap items-start gap-3">
        <Tabs items={[
          tab('todos', 'Todos'), tab('active', 'Ativos'), tab('draft', 'Rascunhos'), tab('archived', 'Arquivados'),
          { href: `${base}?filtro=stock-baixo`, label: 'Stock baixo', active: filtro === 'stock-baixo' },
        ]} />
        <SearchBox action={base} defaultValue={q} placeholder="Pesquisar produtos…" hidden={estado !== 'todos' ? { estado } : undefined} />
      </div>
      {categories && categories.length > 0 && (
        <div className="scroll-row -mx-4 mb-4 flex gap-2 px-4 text-sm whitespace-nowrap sm:mx-0 sm:flex-wrap sm:px-0">
          <Link href={base} className={`rounded-full border px-3.5 py-2.5 md:px-3 md:py-1 ${!categoria ? 'border-ink bg-ink text-white' : 'border-line bg-surface hover:bg-elevated'}`}>Todas</Link>
          {categories.map((c) => (
            <Link key={c.id} href={`${base}?categoria=${c.id}`}
              className={`rounded-full border px-3.5 py-2.5 md:px-3 md:py-1 ${categoria === c.id ? 'border-ink bg-ink text-white' : 'border-line bg-surface hover:bg-elevated'}`}>
              {c.name}
            </Link>
          ))}
        </div>
      )}

      <Card padded={false}>
        {rows.length === 0 ? (
          <div className="p-5"><EmptyState title="Nenhum produto encontrado">
            <LinkButton href={`${base}/novo`} className="mt-3">Criar o primeiro produto</LinkButton>
          </EmptyState></div>
        ) : (
          <div className={table.wrap}>
            <table className={table.table}>
              <thead><tr>
                <th className={table.th}>Produto</th><th className={table.th}>Categoria</th><th className={`${table.th} text-right`}>Preço</th>
                <th className={`${table.th} text-right`}>Stock</th><th className={table.th}>Estado</th>
              </tr></thead>
              <tbody>
                {rows.map((p) => {
                  const img = assetUrl(p.image?.storage_path);
                  return (
                    <tr key={p.id} className={table.row}>
                      <td data-cell="main" className={table.td}>
                        <Link href={`${base}/${p.id}`} className="flex items-center gap-3">
                          <span className="size-12 shrink-0 overflow-hidden rounded-lg bg-elevated">
                            {img && <Image src={img} alt="" width={48} height={48} className="size-12 object-cover" />}
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate font-semibold hover:underline">{p.name}</span>
                            <span className="block text-xs text-muted">{p.variants} {p.variants === 1 ? 'variante' : 'variantes'}{p.brand ? ` · ${p.brand}` : ''}</span>
                          </span>
                        </Link>
                      </td>
                      <td data-label="Categoria" className={`${table.td} text-muted`}>{p.categories?.name ?? '—'}</td>
                      <td data-label="Preço" className={`${table.td} tnum text-right`}>
                        {p.variants === 0 ? '—' : p.min === p.max ? formatPrice(p.min) : `${formatPrice(p.min)} – ${formatPrice(p.max)}`}
                      </td>
                      <td data-label="Stock" className={`${table.td} tnum text-right`}>
                        <span className={p.available === 0 ? 'font-semibold text-red-700' : p.low ? 'font-semibold text-amber' : ''}>
                          {p.available === 0 ? 'Esgotado' : `${p.available} un.`}
                        </span>
                      </td>
                      <td data-cell="side" className={table.td}><Badge tone={PRODUCT_STATUS[p.status].tone}>{PRODUCT_STATUS[p.status].label}</Badge></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
