import type { Metadata } from 'next';
import { ArrowRight, BadgeCheck, MessageCircle, Quote, RotateCcw, ShieldCheck, Truck, X } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ProductCard, Stars, type Rating } from '@/components/store/product-card';
import { WishlistButton } from '@/components/store/wishlist-button';
import { SortSelect } from '@/components/store/sort-select';
import { featuredCard } from '@/lib/product-display';
import { CustomerReviews } from '@/components/store/customer-reviews';
import { StoreHero } from '@/components/store/store-hero';
import { availablePaymentMethods } from '@/lib/integrations';
import {
  applyFilters, homeBannerProducts, discountPct, filterFacets, getStoreBySlug, listCategories, listProducts, listReviews,
  parseFilters, searchProducts, sortedImages, sortProducts, SORTS, storeBase, storeOrigin,
} from '@/lib/stores';
import { ProductFilters } from '@/components/store/product-filters';
import { myWishlist } from '@/lib/customer-auth';
import { assetUrl, isSupabaseConfigured } from '@/lib/supabase';
import { storeTheme } from '@/lib/verticals';

// Grelha de produtos por estilo de cartão: o mercado mostra mais produtos por linha, a boutique dá mais ar.
const GRID = {
  standard: 'gap-x-3 gap-y-6 sm:gap-6 lg:grid-cols-3 xl:grid-cols-4',
  editorial: 'gap-x-3 gap-y-8 sm:gap-x-6 sm:gap-y-10 lg:grid-cols-3 xl:grid-cols-4',
  compact: 'gap-x-3 gap-y-6 sm:gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5',
} as const;

type Props = {
  params: Promise<{ store: string }>;
  searchParams: Promise<{ categoria?: string; promo?: string; q?: string; ordem?: string; min?: string; max?: string; stock?: string; o?: string | string[] }>;
};

// Página inicial da loja. Cada secção só aparece quando há dados reais para a preencher
// (categorias, promoções, avaliações), por isso uma loja nova continua limpa.
// Os textos e o formato das fotografias seguem o ramo da loja (lib/verticals.ts).
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const store = await getStoreBySlug((await params).store);
  if (!store) return {};
  const { categoria, q, min, max, stock, o } = await searchParams;
  const origin = storeOrigin(store);
  return {
    // Pesquisas e filtros não são indexados; categorias sim, cada uma no seu endereço.
    ...(q || min || max || stock || o ? { robots: { index: false, follow: true } } : {}),
    alternates: { canonical: categoria ? `${origin}?categoria=${encodeURIComponent(categoria)}` : origin },
    openGraph: { url: origin },
  };
}

export default async function StoreHome({ params, searchParams }: Props) {
  const store = await getStoreBySlug((await params).store);
  if (!store) notFound();
  const query = await searchParams;
  const [products, categories, reviews, base, methods, wishlist] = await Promise.all([
    listProducts(store.id), listCategories(store.id), listReviews(store.id), storeBase(store.slug), availablePaymentMethods(store.id),
    isSupabaseConfigured ? myWishlist(store.id) : ([] as string[]),
  ]);
  const theme = storeTheme(store.settings);
  const { vertical, layout } = theme;
  const home = base || '/';
  const search = (query.q ?? '').trim().slice(0, 80);
  const sort = query.ordem && query.ordem in SORTS ? query.ordem : 'recentes';

  // Avaliações por produto e média geral.
  const ratings = new Map<string, Rating>();
  for (const r of reviews) {
    const cur = ratings.get(r.product_id) ?? { avg: 0, count: 0 };
    ratings.set(r.product_id, { avg: (cur.avg * cur.count + r.rating) / (cur.count + 1), count: cur.count + 1 });
  }
  const overall = reviews.length ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length : 0;
  const productName = new Map(products.map((p) => [p.id, p.name]));
  const testimonials = reviews.filter((r) => r.rating >= 4 && r.body).slice(0, 3);

  // Só categorias com produtos; a imagem é a do primeiro produto da categoria.
  const usedCategories = categories
    .map((c) => ({ ...c, product: products.find((p) => p.category_id === c.id && p.product_images.length) }))
    .filter((c) => products.some((p) => p.category_id === c.id));
  const activeCategory = usedCategories.find((c) => c.slug === query.categoria);
  const { onSale, maxDiscount, hasNew, heroPicks, promoImage } = homeBannerProducts(products);
  const mainBanner = store.settings.main_banner;
  const promoBanner = store.settings.promo_banner;
  const promoPhoto = assetUrl(promoBanner?.image || promoImage);
  const promoOnly = query.promo === '1' && onSale.length > 0;
  const filters = parseFilters(query);
  const browsing = Boolean(search || activeCategory || promoOnly || filters.active);

  const scoped = searchProducts(products, search).filter((p) => (!activeCategory || p.category_id === activeCategory.id) && (!promoOnly || discountPct(p) > 0));
  const facets = filterFacets(scoped);
  const shown = sortProducts(applyFilters(scoped, filters), sort);
  const listTitle = search ? `Resultados para “${search}”` : activeCategory?.name ?? (promoOnly ? 'Promoções' : vertical.listTitle);
  const [one, many] = vertical.items;
  const tiles = layout.hero !== 'banner'; // categorias em mosaico no telemóvel (o mercado usa círculos)


  const filterHref = (q: string) => `${home}${q ? `?${q}` : ''}#produtos`;
  const chip = (active: boolean) =>
    `shrink-0 whitespace-nowrap rounded-full border px-4 py-2.5 text-sm font-medium transition md:py-2 ${
      active ? 'border-ink bg-ink text-white' : 'border-line bg-surface text-ink hover:border-line-strong'
    }`;

  const payText = methods.length
    ? methods.map((m) => (m.method === 'card' ? 'cartão' : m.label)).join(', ').replace(/, ([^,]*)$/, ' e $1')
    : 'Pagamento protegido';

  return (
    <main>
      {!browsing && (
        <>
          <StoreHero variant={layout.hero} title={mainBanner?.title || store.settings.tagline || store.name} text={mainBanner?.description || store.settings.hero_text}
            sideCards={mainBanner?.sideCards}
            featured={mainBanner?.sideCards?.productId ? featuredCard(products.find((p) => p.id === mainBanner.sideCards?.productId)) : undefined}
            campaignImage={mainBanner?.image} ctaHref={mainBanner?.category && categories.some((c) => c.slug === mainBanner.category)
              ? filterHref(`categoria=${encodeURIComponent(mainBanner.category)}`) : '#produtos'}
            eyebrow={mainBanner?.eyebrow || (hasNew ? 'Novidades na loja' : vertical.label)} cta={mainBanner?.button || vertical.cta} picks={heroPicks} base={base}
            promoHref={filterHref('promo=1')} maxDiscount={maxDiscount} saleCount={onSale.length} rating={{ avg: overall, count: reviews.length }} />

          {/* ---------- Garantias ---------- */}
          <section aria-label="Porquê comprar aqui" className="mx-auto max-w-[1360px] sm:px-12">
            <ul className={`grid grid-cols-2 divide-line border-y border-line bg-surface max-sm:mt-4 max-sm:px-3 sm:border-x lg:grid-cols-4 lg:divide-x ${
              layout.hero === 'mosaic' ? 'sm:-mt-px sm:rounded-b-card sm:border-t-0' : 'sm:mt-6 sm:rounded-card'}`}>
              {[
                { icon: Truck, title: 'Entrega com seguimento', text: 'Continente, ilhas e estrangeiro' },
                { icon: ShieldCheck, title: 'Pagamento seguro', text: payText },
                { icon: RotateCcw, title: theme.returns.title, text: theme.returns.text },
                { icon: MessageCircle, title: 'Fale connosco', text: store.email ?? store.phone ?? 'Resposta em 24h úteis' },
              ].map(({ icon: Icon, title, text }) => (
                <li key={title} className="flex items-center gap-2 border-line min-w-0 max-sm:px-2 max-sm:py-2.5 sm:gap-3 sm:p-5 max-lg:odd:border-r max-lg:nth-[-n+2]:border-b">
                  <span className="flex shrink-0 items-center justify-center text-emerald sm:size-10 sm:rounded-xl sm:bg-emerald-soft">
                    <Icon className="size-4 sm:size-5" aria-hidden />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[13px] font-medium sm:text-sm sm:font-semibold">{title}</span>
                    <span className="block truncate text-xs text-muted max-sm:hidden">{text}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>

          {/* ---------- Categorias ---------- */}
          {usedCategories.length > 1 && (
            <section className="mx-auto max-w-[1360px] px-4 pt-8 sm:px-12 sm:pt-16" aria-labelledby="titulo-categorias">
              <h2 id="titulo-categorias" className="text-xl font-bold sm:text-3xl">Explorar por categoria</h2>
              <ul className={tiles
                ? 'mt-4 grid grid-cols-[repeat(auto-fill,minmax(min(100%,8.5rem),1fr))] gap-2.5 sm:mt-6 sm:gap-6 lg:flex lg:flex-wrap lg:pb-2'
                : 'mt-4 grid grid-cols-[repeat(auto-fill,minmax(min(100%,4.75rem),1fr))] gap-x-2 gap-y-4 sm:mt-6 sm:gap-6 lg:flex lg:flex-wrap lg:pb-2'}>
                {usedCategories.map((c) => {
                  const img = c.product && sortedImages(c.product)[0];
                  return (
                    <li key={c.id} className="min-w-0">
                      <Link href={filterHref(`categoria=${c.slug}`)} className={`group flex flex-col items-center text-center lg:w-32 sm:gap-3 ${
                        tiles ? `max-sm:relative max-sm:justify-end max-sm:overflow-hidden ${layout.card === 'editorial' ? '' : 'max-sm:rounded-card'} max-sm:aspect-[5/4]` : 'gap-1.5'}`}>
                        <span className={`overflow-hidden bg-elevated transition sm:relative sm:aspect-square sm:w-full sm:rounded-full sm:border-2 sm:border-transparent sm:group-hover:border-emerald ${
                          tiles ? 'max-sm:absolute max-sm:inset-0 max-sm:after:absolute max-sm:after:inset-0 max-sm:after:bg-gradient-to-t max-sm:after:from-black/70 max-sm:after:to-transparent max-sm:after:to-60%' : 'relative aspect-square w-full max-w-16 rounded-full sm:max-w-none'}`}>
                          {img && <Image src={assetUrl(img.storage_path)!} alt="" fill sizes={tiles ? '(min-width: 640px) 144px, 50vw' : '128px'} className="object-cover transition duration-500 group-hover:scale-110" />}
                        </span>
                        <span className={`w-full font-semibold sm:text-sm ${tiles ? 'max-sm:relative max-sm:p-3 max-sm:text-left max-sm:text-[15px] max-sm:text-white' : 'text-xs [overflow-wrap:anywhere]'}`}>{c.name}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </>
      )}

      {/* ---------- Produtos ---------- */}
      <section id="produtos" className={`mx-auto max-w-[1360px] scroll-mt-16 px-4 sm:px-12 md:scroll-mt-32 ${browsing ? 'pt-3 sm:pt-8' : 'pt-9 sm:pt-16'}`} aria-labelledby="titulo-produtos">
        <div className="flex flex-col gap-4 md:flex-row md:flex-wrap md:items-end md:justify-between">
          <div>
            {browsing && (
              <nav aria-label="Breadcrumb" className="mb-1 text-sm text-muted sm:mb-2">
                <Link href={home} className="inline-block py-2 hover:text-ink sm:py-0">Início</Link><span className="mx-2">/</span><span className="text-ink">{listTitle}</span>
              </nav>
            )}
            <h2 id="titulo-produtos" className="text-xl font-bold sm:text-3xl">{listTitle}</h2>
            <p className="mt-1 text-sm text-muted">{shown.length} {shown.length === 1 ? one : many}</p>
          </div>
          <div className="flex min-w-0 max-w-full flex-col gap-3 md:flex-row md:flex-wrap md:items-center md:gap-2">
            {(onSale.length > 0 || usedCategories.length > 1) && (
              <nav aria-label="Filtros" className={`scroll-row -mx-4 flex gap-2 px-4 sm:mx-0 sm:px-0 md:max-w-full ${!browsing && usedCategories.length > 1 ? 'max-md:hidden' : ''}`}>
                <Link href={filterHref(search ? `q=${encodeURIComponent(search)}` : '')} className={chip(!activeCategory && !promoOnly)}>Todos</Link>
                {usedCategories.map((c) => (
                  <Link key={c.id} href={filterHref(`categoria=${c.slug}`)} className={chip(activeCategory?.id === c.id)}>{c.name}</Link>
                ))}
                {onSale.length > 0 && <Link href={filterHref('promo=1')} className={chip(promoOnly)}>Promoções</Link>}
              </nav>
            )}
            <div className="flex items-center border-line max-sm:-mx-4 max-md:border-y md:contents">
              {products.length > 1 && <SortSelect options={SORTS} value={sort} />}
              {scoped.length > 1 && (
                <ProductFilters facets={facets} filters={filters} action={`${home}#produtos`}
                  keep={{ q: search, categoria: activeCategory?.slug, promo: promoOnly ? '1' : undefined, ordem: query.ordem }} />
              )}
            </div>
          </div>
        </div>
        {search && (
          <Link href={filterHref('')} className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-elevated px-4 py-2.5 text-sm font-medium hover:bg-line md:px-3 md:py-1.5">
            <X className="size-3.5" aria-hidden /> Limpar pesquisa
          </Link>
        )}

        {shown.length === 0 ? (
          <div className="mt-8 rounded-card border border-dashed border-line-strong p-6 text-center text-muted sm:p-10">
            <p>{products.length === 0 ? 'Ainda não há produtos publicados.' : search ? `Não encontrámos ${many} para “${search}”.` : `Nenhum ${one} neste filtro.`}</p>
            {products.length > 0 && <Link href={filterHref('')} className="mt-2 inline-block py-2.5 font-semibold text-ink underline">Ver tudo</Link>}
          </div>
        ) : (
          <ul className={`mt-5 grid grid-cols-[repeat(auto-fill,minmax(min(100%,8.5rem),1fr))] sm:mt-8 sm:grid-cols-2 ${GRID[layout.card]}`}>
            {shown.map((p, i) => (
              <li key={p.id} className="relative">
                <ProductCard product={p} href={`${base}/produto/${p.slug}`} rating={ratings.get(p.id)} aspect={theme.aspect} variant={layout.card}
                  priority={i < 4 && (browsing || heroPicks.length === 0)} />
                {isSupabaseConfigured && (
                  <div className="absolute top-1.5 right-1.5 z-10 sm:hidden">
                    <WishlistButton slug={store.slug} productId={p.id} saved={wishlist.includes(p.id)} compact />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ---------- Faixa de promoções ---------- */}
      {onSale.length > 0 && !browsing && !promoBanner?.hidden && (
        <section className="mx-auto max-w-[1360px] px-4 pt-8 sm:px-12 sm:pt-16">
          <div className="relative grid overflow-hidden rounded-[1.5rem] bg-gradient-to-br from-ink via-ink to-emerald text-white md:grid-cols-2">
            <div aria-hidden className="absolute -left-20 -top-20 size-72 rounded-full bg-emerald/30 blur-3xl" />
            <div className="relative p-4 sm:p-12">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-white/70">{promoBanner?.eyebrow || 'Por tempo limitado'}</p>
              <h2 className="mt-3 text-3xl font-bold sm:text-5xl">Até −{maxDiscount}%</h2>
              <p className="mt-3 max-w-sm text-white/70">
                {onSale.length} {onSale.length === 1 ? `${one} com preço especial` : `${many} com preço especial`}, enquanto houver stock.
              </p>
              <Link href={filterHref('promo=1')} id="banner-ver-promocoes"
                className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl bg-white max-sm:min-h-11 sm:mt-8 px-5 py-2.5 sm:px-6 sm:py-3.5 text-sm font-semibold text-ink transition hover:-translate-y-0.5">
                Ver promoções <ArrowRight className="size-4" aria-hidden />
              </Link>
            </div>
            {promoPhoto && (
              <div className={`relative md:min-h-[280px] ${promoBanner?.image ? 'min-h-40' : 'hidden md:block'}`}>
                <Image src={promoPhoto} alt="" fill sizes="50vw"
                  className="object-cover [mask-image:linear-gradient(to_right,transparent,black_35%)]" />
              </div>
            )}
          </div>
        </section>
      )}

      {/* ---------- Avaliações ---------- */}
      {testimonials.length > 0 && !browsing && (
        <CustomerReviews rating={<><Stars value={overall} /> {overall.toLocaleString('pt-PT', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} / 5</>}>
          <ul className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(min(100%,17rem),1fr))] gap-3 sm:mt-8 sm:gap-6 lg:grid-cols-3">
            {testimonials.map((r, i) => (
              <li key={i} className="flex min-w-0 flex-col gap-2 rounded-card border border-line bg-surface p-4 [overflow-wrap:anywhere] sm:gap-3 sm:p-6">
                <Quote className="hidden size-6 text-emerald sm:block" aria-hidden />
                <Stars value={r.rating} />
                {r.title && <p className="font-semibold">{r.title}</p>}
                <p className="sm:line-clamp-5 text-sm leading-relaxed text-muted">{r.body}</p>
                <p className="mt-auto flex flex-wrap items-center gap-x-2 border-t border-line pt-3 text-xs text-muted">
                  {r.order_id && <span className="inline-flex items-center gap-1 font-semibold text-emerald"><BadgeCheck className="size-3.5" aria-hidden />Compra verificada</span>}
                  {productName.get(r.product_id) && <span>{productName.get(r.product_id)}</span>}
                </p>
              </li>
            ))}
          </ul>
        </CustomerReviews>
      )}
    </main>
  );
}
