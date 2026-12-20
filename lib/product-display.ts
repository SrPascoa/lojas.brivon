import type { Product, Variant } from './stores';

// Maior desconto do produto em % (pelo preço riscado), ou 0.
export function discountPct(p: Product): number {
  return Math.max(0, ...p.product_variants.map((v) =>
    v.compare_at_price_cents ? Math.round((1 - v.price_cents / v.compare_at_price_cents) * 100) : 0));
}

export function isNew(p: Product, days = 30): boolean {
  return !!p.published_at && Date.now() - new Date(p.published_at).getTime() < days * 86_400_000;
}

export function available(v: Variant): number {
  return Math.max(0, v.stock_on_hand - v.stock_reserved);
}

export function sortedImages(p: Product) {
  return [...p.product_images].sort((a, b) => a.position - b.position);
}

export function featuredCard(p: Product | undefined) {
  if (!p || !p.product_images.length || !p.product_variants.some((v) => available(v) > 0)) return undefined;
  return { id: p.id, slug: p.slug, name: p.name, image: sortedImages(p)[0].storage_path,
    price: fromPrice(p)!.price_cents, discount: discountPct(p) };
}
export type FeaturedCard = NonNullable<ReturnType<typeof featuredCard>>;

export function fromPrice(p: Product): Variant | undefined {
  return [...p.product_variants].sort((a, b) => a.price_cents - b.price_cents)[0];
}
