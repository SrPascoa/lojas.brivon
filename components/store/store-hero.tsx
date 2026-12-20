import { ArrowRight, BadgeCheck, Sparkles, Tag } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { Stars } from '@/components/store/product-card';
import { formatPrice } from '@/lib/format';
import { discountPct, featuredCard, fromPrice, sortedImages, type FeaturedCard } from '@/lib/product-display';
import type { Product } from '@/lib/stores';
import { assetUrl } from '@/lib/supabase';
import { PROMO_COLORS, type SideCards, type TemplateParts } from '@/lib/verticals';

type Props = {
  variant: TemplateParts['hero'];
  title: string;
  campaignImage?: string;
  sideCards?: SideCards;
  featured?: FeaturedCard;
  ctaHref: string;
  text?: string;
  /** Etiqueta por cima do título ("Novidades na loja" ou o ramo). */
  eyebrow: string;
  cta: string;
  /** Produtos com imagem e stock, os com desconto primeiro. */
  picks: Product[];
  base: string;
  promoHref: string;
  maxDiscount: number;
  saleCount: number;
  rating: { avg: number; count: number };
};

const image = (p: Product) => sortedImages(p)[0];

// Destaque inicial da loja, numa de três variantes (lib/verticals.ts → TEMPLATES):
//   mosaic:    texto à esquerda e mosaico de 1 a 3 fotografias à direita (clássico); em telemóvel, um
//              cartão com uma só fotografia e o texto por cima.
//   fullbleed: uma fotografia de largura total com o texto por cima (boutique).
//   banner:    banner principal + cartões de promoção e produto ao lado (mercado).
export function StoreHero(p: Props) {
  if (p.variant === 'fullbleed') return <FullBleed {...p} />;
  if (p.variant === 'banner') return <Banner {...p} />;
  return <Mosaic {...p} />;
}

/** light: sobre fotografia; com 'mobile', só em telemóvel. */
function Buttons({ ctaHref, cta, promoHref, maxDiscount, saleCount, light }: Props & { light?: boolean | 'mobile' }) {
  const button = 'inline-flex items-center justify-center gap-2 rounded-xl px-6 text-sm font-semibold sm:whitespace-nowrap transition max-sm:max-w-full max-sm:text-center max-sm:[overflow-wrap:anywhere] max-sm:min-h-11 max-sm:grow max-sm:px-3.5 sm:py-3.5';
  const solid = light === 'mobile' ? 'bg-white text-ink sm:bg-ink sm:text-white' : light ? 'bg-white text-ink' : 'bg-ink text-white';
  const onPhoto = 'border-white/50 text-white hover:border-white hover:bg-white/10';
  const outline = light === 'mobile' ? `max-sm:border-white/50 max-sm:text-white sm:border-line-strong sm:bg-surface sm:hover:border-ink`
    : light ? onPhoto : 'border-line-strong bg-surface hover:border-ink';
  return (
    <div className="mt-5 flex w-full flex-wrap gap-2.5 sm:mt-8 sm:gap-3">
      <Link href={ctaHref} id="hero-ver-produtos"
        className={`${button} hover:-translate-y-0.5 hover:shadow-lift ${solid}`}>
        {cta} <ArrowRight className="size-4 max-sm:hidden" aria-hidden />
      </Link>
      {saleCount > 0 && (
        <Link href={promoHref} id="hero-ver-promocoes"
          className={`${button} border ${outline}`}>
          <span>Promoções<span className="max-sm:hidden"> até −{maxDiscount}%</span></span>
        </Link>
      )}
    </div>
  );
}

function RatingLine({ rating, light }: { rating: Props['rating']; light?: boolean | 'mobile' }) {
  if (!rating.count) return null;
  return (
    <p className={`mt-4 flex flex-wrap items-center gap-2 text-sm sm:mt-8 ${light === 'mobile' ? 'text-white/85 sm:text-muted' : light ? 'text-white/80' : 'text-muted'}`}>
      <Stars value={rating.avg} />
      <span>
        <strong className={`tnum ${light === 'mobile' ? 'text-white sm:text-ink' : light ? 'text-white' : 'text-ink'}`}>{rating.avg.toFixed(1)}</strong> em {rating.count} {rating.count === 1 ? 'avaliação' : 'avaliações'} de clientes
      </span>
    </p>
  );
}

// ---------------------------------------------------------------------------- Clássico
function Mosaic(p: Props) {
  const { picks, base } = p;
  const spotlight = picks[0];
  const price = spotlight && fromPrice(spotlight);
  const cover = p.campaignImage ? { storage_path: p.campaignImage, alt: '' } : spotlight && image(spotlight); // em telemóvel o texto fica por cima desta fotografia
  const light = cover ? 'mobile' : false;
  return (
    <section className="relative overflow-hidden from-surface via-canvas to-emerald-soft sm:border-b sm:border-line sm:bg-gradient-to-br">
      <div aria-hidden className="pointer-events-none absolute -right-32 -top-32 size-[480px] rounded-full bg-emerald/10 blur-3xl max-sm:hidden" />
      <div className="relative mx-auto grid max-w-[1360px] items-center gap-8 px-4 pt-4 sm:gap-12 sm:px-12 sm:py-14 lg:grid-cols-2 lg:py-20">
        <div className={`reveal ${cover ? 'max-sm:relative max-sm:isolate max-sm:flex max-sm:min-h-[clamp(16rem,54svh,26rem)] max-sm:flex-col max-sm:items-start max-sm:justify-end max-sm:overflow-hidden max-sm:rounded-card max-sm:bg-ink max-sm:p-5 max-sm:text-white' : 'max-sm:py-6'}`}>
          {cover && (
            <div className="absolute inset-0 -z-10 sm:hidden">
              <Image src={assetUrl(cover.storage_path)!} alt={p.campaignImage ? '' : cover.alt || spotlight.name} fill priority sizes="(min-width: 640px) 1px, 100vw" className="object-cover" />
              <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent" />
            </div>
          )}
          <span className={`inline-flex items-center gap-2 rounded-full border border-emerald/20 bg-emerald-soft px-3 py-1 text-xs font-semibold text-emerald ${cover ? 'max-sm:border-0 max-sm:bg-white/95' : ''}`}>
            <Sparkles className="size-3.5" aria-hidden />
            {p.eyebrow}
          </span>
          <h1 className="mt-3 text-[clamp(1.625rem,8.4vw,2.125rem)] font-bold leading-[1.08] text-balance sm:mt-5 sm:text-6xl sm:leading-[1.05]">{p.title}</h1>
          {p.text && <p className={`mt-2.5 max-w-xl text-pretty max-sm:line-clamp-3 max-sm:text-[15px] sm:mt-5 sm:text-lg sm:leading-relaxed ${cover ? 'text-white/85 sm:text-muted' : 'text-muted'}`}>{p.text}</p>}
          <Buttons {...p} light={light} />
          <RatingLine rating={p.rating} light={light} />
        </div>

        {p.campaignImage ? (
          <Link href={p.ctaHref} aria-label={p.cta} className="relative hidden h-[520px] overflow-hidden rounded-card sm:block">
            <Image src={assetUrl(p.campaignImage)!} alt="" fill priority sizes="50vw" className="object-cover" />
          </Link>
        ) : picks.length > 0 && (
          <div className="reveal relative hidden h-[520px] grid-cols-5 grid-rows-2 gap-4 sm:grid" style={{ animationDelay: '120ms' }}>
            {picks.map((x, i) => {
              const img = image(x);
              const span = picks.length === 1 ? 'col-span-5 row-span-2'
                : i === 0 ? 'col-span-3 row-span-2'
                : picks.length === 2 ? 'col-span-2 row-span-2' : 'col-span-2';
              return (
                <Link key={x.id} href={`${base}/produto/${x.slug}`} aria-label={x.name}
                  className={`group relative overflow-hidden rounded-card bg-elevated shadow-lift ${span}`}>
                  <Image src={assetUrl(img.storage_path)!} alt={img.alt || x.name} fill priority
                    sizes="(min-width: 1024px) 30vw, (min-width: 640px) 60vw, 1px" className="object-cover transition duration-700 group-hover:scale-105" />
                </Link>
              );
            })}
            {spotlight && price && (
              <Link href={`${base}/produto/${spotlight.slug}`}
                className="absolute -bottom-5 left-3 flex max-w-[min(260px,80%)] items-center gap-3 rounded-2xl border border-line bg-surface/95 p-3 pr-5 shadow-lift backdrop-blur transition hover:-translate-y-0.5 sm:left-8">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-soft text-emerald">
                  <BadgeCheck className="size-5" aria-hidden />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{spotlight.name}</span>
                  <span className="tnum text-sm text-muted">
                    {formatPrice(price.price_cents)}
                    {discountPct(spotlight) > 0 && <span className="ml-2 font-semibold text-emerald">−{discountPct(spotlight)}%</span>}
                  </span>
                </span>
              </Link>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------- Boutique
function FullBleed(p: Props) {
  const cover = p.campaignImage ? { storage_path: p.campaignImage, alt: '' } : p.picks[0] && image(p.picks[0]);
  if (!cover) {
    // Sem fotografias: título centrado, sóbrio.
    return (
      <section className="border-b border-line bg-emerald-soft">
        <div className="reveal mx-auto max-w-3xl px-4 py-14 text-center sm:py-28">
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-emerald">{p.eyebrow}</p>
          <h1 className="mt-4 text-[clamp(1.75rem,9vw,2.25rem)] font-bold leading-[1.08] text-balance sm:mt-5 sm:text-6xl sm:leading-[1.05]">{p.title}</h1>
          {p.text && <p className="mx-auto mt-4 max-w-xl leading-relaxed sm:mt-5 sm:text-lg text-pretty text-muted">{p.text}</p>}
          <div className="flex justify-center"><Buttons {...p} /></div>
        </div>
      </section>
    );
  }
  return (
    <section className="relative flex min-h-[clamp(18rem,60svh,30rem)] items-end overflow-hidden bg-ink text-white sm:min-h-[clamp(400px,85svh,640px)] lg:min-h-[640px] lg:h-[78vh] lg:max-h-[820px]">
      <Image src={assetUrl(cover.storage_path)!} alt={p.campaignImage ? '' : cover.alt || p.picks[0].name} fill priority sizes="100vw" className="object-cover" />
      <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/35 to-black/5 sm:from-black/75 sm:via-black/30" />
      <div className="reveal relative mx-auto w-full max-w-[1360px] px-4 pt-24 pb-8 sm:px-12 sm:pb-20">
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-white/80">{p.eyebrow}</p>
        <h1 className="mt-2.5 max-w-3xl text-[clamp(1.75rem,9vw,2.25rem)] font-bold leading-[1.08] text-balance sm:mt-4 sm:text-7xl sm:leading-[1.05]">{p.title}</h1>
        {p.text && <p className="mt-2.5 max-w-xl text-pretty text-white/85 max-sm:line-clamp-3 max-sm:text-[15px] sm:mt-5 sm:text-lg sm:leading-relaxed">{p.text}</p>}
        <Buttons {...p} light />
        <RatingLine rating={p.rating} light />
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------- Mercado
function Banner(p: Props) {
  const [main, automaticProduct] = p.picks;
  const cards = p.sideCards;
  const second = !cards?.hideProduct && (p.featured ?? featuredCard(automaticProduct));
  const promo = p.saleCount > 0 && !cards?.hidePromo;
  const mainImg = p.campaignImage ? { storage_path: p.campaignImage, alt: '' } : main && image(main);
  const side = promo || second;
  return (
    <section className="mx-auto max-w-[1360px] px-4 pt-4 sm:px-12 sm:pt-6">
      <div className={`grid gap-3 sm:gap-4 ${side ? 'lg:grid-cols-3' : ''}`}>
        <div className={`reveal relative grid overflow-hidden sm:min-h-[320px] rounded-2xl bg-ink text-white sm:grid-cols-2 ${side ? 'lg:col-span-2' : ''}`}>
          <div className={`relative z-10 flex flex-col justify-center p-5 max-sm:min-h-[clamp(210px,58vw,260px)] sm:p-10 ${mainImg ? 'max-sm:w-[68%] max-sm:pr-2' : ''}`}>
            <span className="inline-flex w-fit items-center gap-2 rounded-md bg-emerald px-2.5 py-1 text-xs font-bold uppercase tracking-wide">
              <Sparkles className="size-3.5" aria-hidden /> {p.eyebrow}
            </span>
            <h1 className="mt-3 text-[clamp(1.25rem,6.2vw,1.75rem)] font-bold leading-tight text-balance sm:mt-4 sm:text-5xl">{p.title}</h1>
            {p.text && <p className="mt-2 text-white/75 max-sm:line-clamp-2 max-sm:text-[13px] sm:mt-3 sm:line-clamp-3">{p.text}</p>}
            <Buttons {...p} saleCount={0} light />
          </div>
          {mainImg && (
            <Link href={p.campaignImage ? p.ctaHref : `${p.base}/produto/${main.slug}`} aria-label={p.campaignImage ? p.cta : main.name} className="max-sm:absolute max-sm:inset-y-0 max-sm:right-0 max-sm:w-[54%] sm:relative sm:min-h-[240px]">
              <Image src={assetUrl(mainImg.storage_path)!} alt={p.campaignImage ? '' : mainImg.alt || main.name} fill priority sizes="(min-width: 1024px) 33vw, 54vw"
                className="object-cover [mask-image:linear-gradient(to_right,transparent,black_85%)] sm:[mask-image:linear-gradient(to_right,transparent,black_30%)]" />
            </Link>
          )}
        </div>

        {side && (
          <div className={`grid gap-3 sm:gap-4 lg:grid-cols-1 ${promo && second ? 'grid-cols-[repeat(auto-fit,minmax(min(100%,8.5rem),1fr))] sm:grid-cols-2 lg:grid-cols-1' : ''}`}>
            {promo && (
              <Link href={p.promoHref} id="hero-ver-promocoes"
                className={`group flex flex-col items-start justify-between gap-3 rounded-2xl ${PROMO_COLORS[cards?.promoColor ?? 'red']?.style ?? 'bg-red-600'} p-3 sm:gap-4 sm:p-6 text-white transition hover:-translate-y-0.5 hover:shadow-lift`}>
                <Tag className="hidden size-5 shrink-0 sm:block sm:size-6" aria-hidden />
                <span>
                  <span className="block text-xs font-semibold uppercase tracking-wide text-white/90 sm:text-sm">{cards?.promoLabel || 'Promoções'}</span>
                  <span className="block text-xl leading-tight font-bold sm:text-4xl">Até −{p.maxDiscount}%</span>
                  <span className="mt-1 inline-flex items-center gap-1 text-xs font-semibold sm:text-sm">
                    {p.saleCount} com preço especial <ArrowRight className="size-4 max-sm:hidden transition group-hover:translate-x-1" aria-hidden />
                  </span>
                </span>
              </Link>
            )}
            {second && (
              <Link href={`${p.base}/produto/${second.slug}`}
                className="group flex gap-2.5 rounded-2xl border border-line bg-surface p-3 max-sm:flex-col max-sm:justify-between sm:items-center sm:gap-4 sm:p-4 transition hover:border-ink hover:shadow-lift">
                <span className="relative size-10 shrink-0 overflow-hidden rounded-xl sm:size-24 bg-elevated">
                  <Image src={assetUrl(second.image)!} alt="" fill sizes="96px" className="object-cover transition duration-500 group-hover:scale-105" />
                </span>
                <span className="min-w-0">
                  <span className="text-xs font-bold uppercase tracking-wide text-emerald max-sm:hidden">{cards?.productLabel || 'Em destaque'}</span>
                  <span className="block [overflow-wrap:anywhere] sm:line-clamp-2 text-sm font-semibold sm:mt-1 sm:text-base">{second.name}</span>
                  <span className="tnum mt-0.5 block text-sm font-bold sm:mt-1 sm:text-lg">
                    {formatPrice(second.price)}
                    {second.discount > 0 && <span className="ml-2 text-sm text-red-600">−{second.discount}%</span>}
                  </span>
                </span>
              </Link>
            )}
          </div>
        )}
      </div>
      <RatingLine rating={p.rating} />
    </section>
  );
}
