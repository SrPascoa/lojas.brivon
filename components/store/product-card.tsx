import { ArrowRight, Star } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { formatPrice } from '@/lib/format';
import { available, discountPct, fromPrice, isNew, sortedImages } from '@/lib/product-display';
import type { Product } from '@/lib/stores';
import { assetUrl } from '@/lib/supabase';
import type { TemplateParts } from '@/lib/verticals';

export type Rating = { avg: number; count: number };

export function Stars({ value, className = 'size-3.5' }: { value: number; className?: string }) {
  return (
    <span className="inline-flex text-amber" aria-label={`${value.toFixed(1)} de 5 estrelas`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} className={`${className} ${i <= Math.round(value) ? 'fill-current' : 'fill-none opacity-40'}`} aria-hidden />
      ))}
    </span>
  );
}

export function ProductCard({ product: p, href, rating, priority, aspect = 'aspect-[3/4]', variant = 'standard' }: {
  product: Product; href: string; rating?: Rating; priority?: boolean; /** Classe do formato das fotografias (lib/verticals.ts → ASPECTS). */ aspect?: string;
  /** Estilo do modelo da loja (lib/verticals.ts → TEMPLATES). */ variant?: TemplateParts['card'];
}) {
  const images = sortedImages(p);
  const image = images[0];
  const cheapest = fromPrice(p);
  const stock = p.product_variants.reduce((n, v) => n + available(v), 0);
  const discount = discountPct(p);
  const variesInPrice = new Set(p.product_variants.map((v) => v.price_cents)).size > 1;

  // Um só destaque por cartão, por ordem de importância para quem compra.
  const badge =
    stock === 0 ? { text: 'Esgotado', cls: 'bg-elevated text-muted' }
    : discount > 0 ? { text: `−${discount}%`, cls: 'bg-ink text-white' }
    : isNew(p) ? { text: 'Novidade', cls: 'bg-emerald text-white' }
    : stock <= 3 ? { text: 'Últimas unidades', cls: 'bg-amber-soft text-amber' }
    : null;
  const sizes = '(min-width: 1280px) 25vw, (min-width: 1024px) 33vw, 50vw';
  const price = cheapest && (
    <>
      {variesInPrice ? 'Desde ' : ''}
      {formatPrice(cheapest.price_cents)}
    </>
  );

  // Boutique: sem moldura, fotografia em destaque e a segunda fotografia ao passar o rato.
  if (variant === 'editorial') {
    const second = images[1];
    return (
      <Link href={href} className="group flex h-full flex-col">
        <div className={`relative overflow-hidden bg-elevated sm:rounded-lg ${aspect}`}>
          {image && (
            <Image src={assetUrl(image.storage_path)!} alt={image.alt || p.name} fill sizes={sizes} priority={priority}
              className={`object-cover transition duration-700 ${second ? 'group-hover:opacity-0' : 'group-hover:scale-105'} ${stock === 0 ? 'opacity-60 grayscale' : ''}`} />
          )}
          {second && (
            <Image src={assetUrl(second.storage_path)!} alt="" fill sizes={sizes}
              className="object-cover opacity-0 transition duration-700 group-hover:opacity-100" />
          )}
          {badge && (
            <span className="absolute left-2 max-sm:bottom-2 bg-surface/95 sm:left-3 sm:top-3 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.15em] text-ink">{badge.text}</span>
          )}
        </div>
        <div className="flex flex-1 flex-col gap-1 pt-3 sm:pt-4">
          {p.brand && <span className="truncate text-[10px] font-semibold uppercase tracking-[0.2em] text-muted">{p.brand}</span>}
          <h3 className="line-clamp-2 font-display text-[15px] leading-snug sm:text-base group-hover:underline group-hover:underline-offset-4">{p.name}</h3>
          {cheapest && (
            <span className="flex flex-wrap items-baseline gap-x-2">
              <span className="tnum text-[15px]">{price}</span>
              {cheapest.compare_at_price_cents && <span className="tnum text-sm text-muted line-through">{formatPrice(cheapest.compare_at_price_cents)}</span>}
            </span>
          )}
        </div>
      </Link>
    );
  }

  // Mercado: denso, preço forte e botão sempre visível.
  if (variant === 'compact') {
    return (
      <Link href={href} className="group flex h-full flex-col transition sm:overflow-hidden sm:rounded-xl sm:border sm:border-line sm:bg-surface sm:hover:border-ink sm:hover:shadow-lift">
        <div className={`relative overflow-hidden bg-elevated max-sm:rounded-lg ${aspect}`}>
          {image && (
            <Image src={assetUrl(image.storage_path)!} alt={image.alt || p.name} fill sizes={sizes} priority={priority}
              className={`object-cover transition duration-500 group-hover:scale-105 ${stock === 0 ? 'opacity-60 grayscale' : ''}`} />
          )}
          {badge && (
            <span className={`absolute left-2 max-sm:bottom-2 rounded-md px-2 sm:top-2 py-0.5 text-xs font-bold ${discount > 0 && stock > 0 ? 'bg-red-600 text-white' : badge.cls}`}>{badge.text}</span>
          )}
        </div>
        <div className="flex flex-1 flex-col gap-1 pt-2.5 sm:p-3">
          <h3 className="line-clamp-2 text-sm font-medium leading-snug">{p.name}</h3>
          {rating && rating.count > 0 && (
            <span className="flex items-center gap-1 text-xs text-muted">
              <Stars value={rating.avg} className="size-3" /><span className="tnum">({rating.count})</span>
            </span>
          )}
          {cheapest && (
            <span className="flex flex-wrap items-baseline gap-x-2 sm:mt-auto sm:pt-1">
              <span className={`tnum text-base font-bold xs:text-lg ${cheapest.compare_at_price_cents ? 'text-red-600' : ''}`}>{price}</span>
              {cheapest.compare_at_price_cents && <span className="tnum text-xs text-muted line-through">{formatPrice(cheapest.compare_at_price_cents)}</span>}
            </span>
          )}
          <span className={`mt-2 flex h-9 items-center justify-center max-sm:hidden rounded-lg text-sm font-semibold transition ${stock === 0 ? 'bg-elevated text-muted' : 'bg-ink text-white group-hover:bg-emerald'}`}>
            {stock === 0 ? 'Esgotado' : 'Ver produto'}
          </span>
        </div>
      </Link>
    );
  }

  return (
    <Link
      href={href}
      className="group flex h-full flex-col transition duration-300 sm:overflow-hidden sm:rounded-card sm:border sm:border-line sm:bg-surface sm:hover:-translate-y-1 sm:hover:border-line-strong sm:hover:shadow-lift"
    >
      <div className={`relative overflow-hidden bg-elevated max-sm:rounded-card ${aspect}`}>
        {image && (
          <Image
            src={assetUrl(image.storage_path)!}
            alt={image.alt || p.name}
            fill
            sizes={sizes}
            className={`object-cover transition duration-700 group-hover:scale-105 ${stock === 0 ? 'opacity-60 grayscale' : ''}`}
            priority={priority}
          />
        )}
        {badge && (
          <span className={`absolute left-2 max-sm:bottom-2 rounded-full px-2.5 sm:left-3 sm:top-3 py-1 text-[11px] font-bold tracking-wide ${badge.cls}`}>
            {badge.text}
          </span>
        )}
        <span className="absolute bottom-3 right-3 flex size-10 translate-y-2 items-center justify-center rounded-full bg-surface text-ink opacity-0 shadow-lift max-sm:hidden transition duration-300 group-hover:translate-y-0 group-hover:opacity-100">
          <ArrowRight className="size-4" aria-hidden />
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-1 pt-2.5 sm:p-4">
        {p.brand && <span className="truncate text-[11px] font-medium uppercase tracking-wider text-muted">{p.brand}</span>}
        <h3 className="line-clamp-2 text-sm font-semibold sm:text-[15px] leading-snug">{p.name}</h3>
        {rating && rating.count > 0 && (
          <span className="flex items-center gap-1.5 text-xs text-muted">
            <Stars value={rating.avg} className="size-3" />
            <span className="tnum">{rating.avg.toFixed(1)} ({rating.count})</span>
          </span>
        )}
        {cheapest && (
          <span className="flex flex-wrap items-baseline gap-x-2 sm:mt-auto sm:pt-2">
            <span className="tnum font-display text-base font-semibold sm:text-xl">{price}</span>
            {cheapest.compare_at_price_cents && (
              <span className="tnum text-[13px] text-muted line-through sm:text-sm">{formatPrice(cheapest.compare_at_price_cents)}</span>
            )}
          </span>
        )}
      </div>
    </Link>
  );
}
