import { ExternalLink, Star, Trash2 } from 'lucide-react';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import { MiniSubmit } from '@/components/form-ui';
import { MobileCollapse } from '@/components/painel/mobile-collapse';
import { Badge, Card, LinkButton, PageHeader } from '@/components/painel/ui';
import {
  centsToInput, formatDateTime, optionsLabel, PRODUCT_STATUS, requirePermission, UUID_RE,
} from '@/lib/painel';
import { assetUrl } from '@/lib/supabase';
import { storeTheme } from '@/lib/verticals';
import { deleteProduct, deleteVariant, makeMainImage, removeImage } from '../actions';
import { AddVariantForm, EditProductForm, ImageUploadForm, StockForm, VariantForm } from '../forms';

const REASONS: Record<string, string> = {
  restock: 'Entrada', adjustment: 'Acerto', return: 'Devolução', reserve: 'Reserva', release: 'Libertação', sale: 'Venda',
};

export default async function EditProductPage({ params, searchParams }: {
  params: Promise<{ storeId: string; productId: string }>; searchParams: Promise<{ criado?: string }>;
}) {
  const { storeId, productId } = await params;
  const { criado } = await searchParams;
  if (!UUID_RE.test(productId)) notFound();
  const { db, store } = await requirePermission(storeId, 'catalog');

  const [{ data: product }, { data: categories }, { data: variants }, { data: images }] = await Promise.all([
    db.from('products').select('id, name, slug, brand, description, category_id, tax_class, status, seo_title, seo_description')
      .eq('id', productId).eq('store_id', storeId).is('deleted_at', null).maybeSingle(),
    db.from('categories').select('id, name').eq('store_id', storeId).is('deleted_at', null).order('position'),
    db.from('product_variants').select('id, sku, options, price_cents, compare_at_price_cents, weight_g, stock_on_hand, stock_reserved, low_stock_threshold, is_active')
      .eq('product_id', productId).is('deleted_at', null).order('position').order('created_at'),
    db.from('product_images').select('id, storage_path, alt, position').eq('product_id', productId).is('deleted_at', null).order('position'),
  ]);
  if (!product) notFound();

  const variantIds = (variants ?? []).map((v) => v.id);
  // Histórico de preços (regra Omnibus): mais baixo dos últimos 30 dias por variante.
  const since30 = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const { data: prices } = variantIds.length
    ? await db.from('price_history').select('variant_id, price_cents, starts_at, ends_at')
        .in('variant_id', variantIds).or(`ends_at.is.null,ends_at.gt.${since30}`)
    : { data: [] };
  const lowest30 = new Map<string, number>();
  for (const p of prices ?? []) lowest30.set(p.variant_id, Math.min(lowest30.get(p.variant_id) ?? Infinity, p.price_cents));

  const { data: movements } = variantIds.length
    ? await db.from('inventory_movements').select('id, variant_id, reason, quantity, note, created_at')
        .in('variant_id', variantIds).order('created_at', { ascending: false }).limit(15)
    : { data: [] };
  const skuOf = new Map((variants ?? []).map((v) => [v.id, v.sku]));
  const base = `/painel/${storeId}/produtos`;

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title={product.name}
        subtitle={<Badge tone={PRODUCT_STATUS[product.status].tone}>{PRODUCT_STATUS[product.status].label}</Badge>}
        actions={<>
          <LinkButton href={base} variant="secondary">← Produtos</LinkButton>
          {product.status === 'active' && (
            <LinkButton href={`/${store.slug}/produto/${product.slug}`} target="_blank" variant="secondary">
              Ver na loja <ExternalLink className="size-3.5" />
            </LinkButton>
          )}
        </>}
      />
      {criado && <p role="status" className="mb-6 rounded-xl bg-emerald-soft px-4 py-3 text-sm text-emerald">Produto criado. Adicione imagens e mais variantes abaixo.</p>}

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card title="Detalhes">
          <EditProductForm storeId={storeId} product={product} categories={categories ?? []} hints={storeTheme(store.settings).vertical.hints} />
        </Card>

        <div className="space-y-6">
          <Card title={`Imagens (${images?.length ?? 0})`}>
            {images && images.length > 0 && (
              <ul className="mb-4 grid grid-cols-2 gap-3 xs:grid-cols-3">
                {images.map((img, i) => (
                  <li key={img.id} className="group relative overflow-hidden rounded-xl border border-line bg-elevated">
                    <Image src={assetUrl(img.storage_path)!} alt={img.alt} width={160} height={200} className="aspect-[4/5] w-full object-cover" />
                    {i === 0 && <Badge tone="bg-ink text-white" className="absolute top-1.5 left-1.5">Principal</Badge>}
                    <div className="absolute inset-x-1.5 bottom-1.5 flex gap-1">
                      {i > 0 && (
                        <form action={makeMainImage.bind(null, storeId, productId, img.id)} className="flex-1">
                          <button title="Tornar principal" aria-label="Tornar principal" className="flex h-10 w-full items-center md:h-7 justify-center rounded-md bg-white/90 text-ink hover:bg-white">
                            <Star className="size-3.5" />
                          </button>
                        </form>
                      )}
                      <form action={removeImage.bind(null, storeId, img.id)} className="flex-1">
                        <button title="Remover" aria-label="Remover imagem" className="flex h-10 w-full items-center md:h-7 justify-center rounded-md bg-white/90 text-red-700 hover:bg-white">
                          <Trash2 className="size-3.5" />
                        </button>
                      </form>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <ImageUploadForm storeId={storeId} productId={productId} />
          </Card>

          <Card title="Movimentos de stock" padded={false}>
            {!movements?.length ? <p className="px-5 pb-5 text-sm text-muted">Ainda sem movimentos.</p> : (
              <ul className="divide-y divide-elevated px-5 pb-3">
                {movements.map((m) => (
                  <li key={m.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <span className="min-w-0">
                      <span className="font-medium">{REASONS[m.reason]}</span>
                      <span className="text-muted"> · {skuOf.get(m.variant_id)}{m.note ? ` · ${m.note}` : ''}</span>
                      <span className="block text-xs text-muted">{formatDateTime(m.created_at)}</span>
                    </span>
                    <span className={`tnum font-semibold ${m.quantity < 0 || m.reason === 'sale' ? 'text-red-700' : 'text-emerald'}`}>
                      {m.quantity > 0 && m.reason !== 'sale' ? '+' : m.reason === 'sale' ? '−' : ''}{Math.abs(m.quantity)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      <h2 className="mt-8 mb-3 font-display text-lg font-semibold">Variantes e stock</h2>
      <div className="space-y-4">
        {(variants ?? []).map((v) => {
          const available = v.stock_on_hand - v.stock_reserved;
          return (
            <Card key={v.id}
              title={<span className="flex flex-wrap items-center gap-2">{v.sku}
                <span className="text-sm font-normal text-muted">{optionsLabel(v.options)}</span>
                {!v.is_active && <Badge>Inativa</Badge>}</span>}
              action={
                <div className="flex items-center gap-3">
                  <span className="tnum text-sm">
                    <strong className={available <= 0 ? 'text-red-700' : available <= v.low_stock_threshold ? 'text-amber' : ''}>{available}</strong>
                    <span className="text-muted"> disponíveis{v.stock_reserved ? ` (${v.stock_reserved} reservadas)` : ''}</span>
                  </span>
                  {(variants?.length ?? 0) > 1 && (
                    <form action={deleteVariant.bind(null, storeId, v.id)}><MiniSubmit variant="danger">Apagar</MiniSubmit></form>
                  )}
                </div>
              }>
              {/* Cada variante tem dois formulários: em telemóvel abrem-se só quando são precisos. */}
              <MobileCollapse label="Editar preço, opções e stock">
                <VariantForm storeId={storeId} hints={storeTheme(store.settings).vertical.hints} variant={{
                  id: v.id, sku: v.sku, options: optionsLabel(v.options), price: centsToInput(v.price_cents),
                  promo: v.compare_at_price_cents != null, compare_at: centsToInput(v.compare_at_price_cents),
                  lowest30: lowest30.has(v.id) ? centsToInput(lowest30.get(v.id)) : '', weight_g: v.weight_g,
                  low_stock_threshold: v.low_stock_threshold, is_active: v.is_active,
                }} />
                <div className="mt-5 border-t border-elevated pt-4">
                  <StockForm storeId={storeId} variantId={v.id} />
                </div>
              </MobileCollapse>
            </Card>
          );
        })}
        <Card title="Adicionar variante"><AddVariantForm storeId={storeId} productId={productId} hints={storeTheme(store.settings).vertical.hints} /></Card>
      </div>

      <Card className="mt-8 border-red-200" title="Zona de perigo">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted">Apagar retira o produto da loja e do painel. As encomendas antigas mantêm-se intactas.</p>
          <form action={deleteProduct.bind(null, storeId, productId)}><MiniSubmit variant="danger">Apagar produto</MiniSubmit></form>
        </div>
      </Card>
    </div>
  );
}
