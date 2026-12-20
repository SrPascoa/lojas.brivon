import type { Metadata } from 'next';
import { BadgeCheck, RotateCcw, ShieldCheck, Truck } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AddToCart } from '@/components/store/add-to-cart';
import { ProductGallery } from '@/components/store/product-gallery';
import { WishlistButton } from '@/components/store/wishlist-button';
import { myWishlist } from '@/lib/customer-auth';
import { isSupabaseConfigured } from '@/lib/supabase';
import { ProductCard, Stars, type Rating } from '@/components/store/product-card';
import { formatPrice } from '@/lib/format';
import { availablePaymentMethods } from '@/lib/integrations';
import {
  available, getProduct, getStoreBySlug, storeOrigin, listCategories, listProducts, listReviews, sortedImages, storeBase,
} from '@/lib/stores';
import { assetUrl } from '@/lib/supabase';
import { storeTheme } from '@/lib/verticals';

type Props = { params: Promise<{ store: string; slug: string }> };

async function load(params: Props['params']) {
  const { store: storeSlug, slug } = await params;
  const store = await getStoreBySlug(storeSlug);
  if (!store) return null;
  const product = await getProduct(store.id, slug);
  return product ? { store, product } : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const data = await load(params);
  if (!data) return {};
  const image = sortedImages(data.product)[0];
  const description = data.product.description?.slice(0, 160) ?? undefined;
  return {
    title: data.product.name,
    description,
    alternates: { canonical: `${storeOrigin(data.store)}/produto/${data.product.slug}` },
    openGraph: { title: data.product.name, description, type: 'website', url: `${storeOrigin(data.store)}/produto/${data.product.slug}`, images: image ? [assetUrl(image.storage_path)!] : undefined },
  };
}

export default async function ProductPage({ params }: Props) {
  const data = await load(params);
  if (!data) notFound();
  const { store, product } = data;
  const theme = storeTheme(store.settings);
  const [base, categories, allProducts, reviews, methods, wishlist] = await Promise.all([
    storeBase(store.slug), listCategories(store.id), listProducts(store.id), listReviews(store.id), availablePaymentMethods(store.id),
    isSupabaseConfigured ? myWishlist(store.id) : ([] as string[]),
  ]);
  const saved = wishlist.includes(product.id);
  const images = sortedImages(product);
  const variants = [...product.product_variants].sort((a, b) => a.position - b.position);
  const category = categories.find((c) => c.id === product.category_id);
  const productReviews = reviews.filter((r) => r.product_id === product.id);
  const rating = productReviews.length ? productReviews.reduce((s, r) => s + r.rating, 0) / productReviews.length : 0;

  // Nome das opções a partir das chaves das variantes: "Tamanho", "Peso · Formato"…
  const optionKeys = [...new Set(variants.flatMap((v) => Object.keys(v.options)))];
  const optionName = optionKeys.length ? optionKeys.join(' · ') : 'Opção';

  // Sugestões: mesma categoria primeiro, depois o resto; só com stock.
  const ratings = new Map<string, Rating>();
  for (const r of reviews) {
    const cur = ratings.get(r.product_id) ?? { avg: 0, count: 0 };
    ratings.set(r.product_id, { avg: (cur.avg * cur.count + r.rating) / (cur.count + 1), count: cur.count + 1 });
  }
  const related = allProducts
    .filter((p) => p.id !== product.id && p.product_variants.some((v) => available(v) > 0))
    .sort((a, b) => Number(b.category_id === product.category_id) - Number(a.category_id === product.category_id))
    .slice(0, 4);

  const payText = methods.map((m) => (m.method === 'card' ? 'cartão' : m.label)).join(', ').replace(/, ([^,]*)$/, ' e $1');

  // schema.org Product (SEO / Google Shopping)
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description: product.description,
    brand: product.brand ? { '@type': 'Brand', name: product.brand } : undefined,
    image: images.map((i) => assetUrl(i.storage_path)),
    aggregateRating: productReviews.length
      ? { '@type': 'AggregateRating', ratingValue: rating.toFixed(1), reviewCount: productReviews.length }
      : undefined,
    offers: variants.map((v) => ({
      '@type': 'Offer',
      sku: v.sku,
      price: (v.price_cents / 100).toFixed(2),
      priceCurrency: 'EUR',
      availability: available(v) > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      seller: { '@type': 'Organization', name: store.name },
    })),
  };

  return (
    <main className="mx-auto max-w-[1360px] px-4 py-1 sm:px-12 sm:py-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />

      <nav aria-label="Breadcrumb" className="mb-1 flex items-center overflow-hidden text-[13px] sm:text-sm whitespace-nowrap text-muted sm:mb-6 sm:flex-wrap sm:whitespace-normal">
        <Link href={base || '/'} className="py-2.5 hover:text-ink sm:py-0">Início</Link>
        {category && <><span className="mx-2">/</span><Link href={`${base || '/'}?categoria=${category.slug}#produtos`} className="py-2.5 hover:text-ink sm:py-0">{category.name}</Link></>}
        <span className="mx-2">/</span>
        <span className="truncate text-ink sm:whitespace-normal">{product.name}</span>
      </nav>

      <div className="grid grid-cols-1 gap-5 sm:gap-10 lg:grid-cols-12">
        <ProductGallery name={product.name} aspect={theme.aspect} images={images.map((i) => ({ url: assetUrl(i.storage_path)!, alt: i.alt || product.name }))}>
          {isSupabaseConfigured && <WishlistButton slug={store.slug} productId={product.id} saved={saved} compact />}
        </ProductGallery>

        <div className="flex flex-col gap-5 sm:gap-6 lg:sticky lg:top-36 lg:col-span-5 lg:self-start">
          <div>
            {product.brand && <p className="text-xs font-medium uppercase tracking-wider text-muted">{product.brand}</p>}
            <h1 className="mt-1 text-[clamp(1.375rem,6.2vw,1.75rem)] leading-tight font-semibold text-balance sm:text-4xl">{product.name}</h1>
            {productReviews.length > 0 && (
              <a href="#avaliacoes" className="mt-1 inline-flex min-h-11 items-center gap-2 text-sm text-muted hover:text-ink sm:mt-2 sm:min-h-0">
                <Stars value={rating} /> {rating.toFixed(1)} · {productReviews.length} {productReviews.length === 1 ? 'avaliação' : 'avaliações'}
              </a>
            )}
          </div>

          <AddToCart
            slug={store.slug}
            base={base}
            optionName={optionName}
            variants={variants.map((v) => ({
              id: v.id,
              label: Object.values(v.options).join(' · ') || 'Único',
              price: formatPrice(v.price_cents),
              priceCents: v.price_cents,
              compareAt: v.compare_at_price_cents && v.compare_at_price_cents > v.price_cents ? formatPrice(v.compare_at_price_cents) : null,
              discount: v.compare_at_price_cents && v.compare_at_price_cents > v.price_cents
                ? Math.round((1 - v.price_cents / v.compare_at_price_cents) * 100) : 0,
              available: available(v),
            }))}
          />

          {/* Em telemóvel o coração está por cima da fotografia. */}
          {isSupabaseConfigured && <div className="max-sm:hidden"><WishlistButton slug={store.slug} productId={product.id} saved={saved} /></div>}

          <ul className="divide-y divide-line border-y border-line text-sm sm:rounded-card sm:border sm:bg-surface">
            {[
              { icon: Truck, title: 'Entrega', text: store.settings.free_shipping_banner || 'Portes calculados no checkout para Portugal, ilhas e estrangeiro.' },
              ...(payText ? [{ icon: ShieldCheck, title: 'Pagamento seguro', text: payText }] : []),
              { icon: RotateCcw, title: theme.returns.title, text: theme.returns.text, href: `${base}/termos#devolucoes` },
            ].map(({ icon: Icon, title, text, href }) => (
              <li key={title} className="flex items-start gap-3 py-4 sm:px-4">
                <Icon className="mt-0.5 size-5 shrink-0 text-emerald" aria-hidden />
                <span>
                  <span className="block font-semibold">{title}</span>
                  <span className="text-muted">{text}</span>
                  {href && <Link href={href} className="ml-1 text-ink underline">Saber mais</Link>}
                </span>
              </li>
            ))}
          </ul>

          {product.description && (
            <section aria-labelledby="titulo-descricao">
              <h2 id="titulo-descricao" className="text-lg font-semibold">Descrição</h2>
              <p className="mt-2 whitespace-pre-line leading-relaxed text-muted">{product.description}</p>
            </section>
          )}
        </div>
      </div>

      {productReviews.length > 0 && (
        <section id="avaliacoes" className="mt-12 scroll-mt-16 sm:mt-16 md:scroll-mt-32" aria-labelledby="titulo-avaliacoes">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h2 id="titulo-avaliacoes" className="text-xl font-bold sm:text-2xl">Avaliações</h2>
            <p className="flex items-center gap-2 text-sm text-muted"><Stars value={rating} /> {rating.toFixed(1)} / 5 · {productReviews.length}</p>
          </div>
          <ul className="max-sm:scroll-row -mx-4 mt-4 flex snap-x scroll-px-4 gap-3 px-4 sm:mx-0 sm:mt-6 sm:grid sm:gap-4 sm:px-0 md:grid-cols-2 lg:grid-cols-3">
            {productReviews.slice(0, 6).map((r, i) => (
              <li key={i} className={`flex flex-col gap-2 rounded-card border border-line bg-surface p-5 max-sm:shrink-0 max-sm:snap-start ${productReviews.length > 1 ? 'max-sm:w-[84%]' : 'max-sm:w-full'}`}>
                <Stars value={r.rating} />
                {r.title && <p className="font-semibold">{r.title}</p>}
                {r.body && <p className="text-sm leading-relaxed text-muted">{r.body}</p>}
                {r.order_id && <p className="mt-auto inline-flex items-center gap-1 pt-2 text-xs font-semibold text-emerald"><BadgeCheck className="size-3.5" aria-hidden />Compra verificada</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {related.length > 0 && (
        <section className="mt-12 sm:mt-16" aria-labelledby="titulo-relacionados">
          <h2 id="titulo-relacionados" className="text-xl font-bold sm:text-2xl">Também pode gostar</h2>
          <ul className="max-sm:scroll-row -mx-4 mt-4 flex snap-x scroll-px-4 gap-3 px-4 sm:mx-0 sm:mt-6 sm:grid sm:grid-cols-2 sm:gap-6 sm:px-0 lg:grid-cols-4">
            {related.map((p) => (
              <li key={p.id} className="max-sm:w-[42%] max-sm:shrink-0 max-sm:snap-start"><ProductCard product={p} href={`${base}/produto/${p.slug}`} rating={ratings.get(p.id)} aspect={theme.aspect} variant={theme.layout.card} /></li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
