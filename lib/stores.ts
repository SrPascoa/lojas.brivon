import { available, discountPct, fromPrice, isNew, sortedImages } from './product-display';
export { available, discountPct, fromPrice, isNew, sortedImages } from './product-display';
import { cache } from 'react';
import { headers } from 'next/headers';
import { demoProducts, demoStores } from './demo-data';
import { publicClient } from './supabase';
import { STORE_BASE_HEADER, STORE_SLUG_RE } from './tenant';
import type { StoreSettings } from './verticals';

export type Store = {
  id: string;
  slug: string;
  name: string;
  logo_path: string | null;
  email: string | null;
  phone: string | null;
  settings: StoreSettings;
  legal_name?: string | null;
  nif?: string | null;
  address?: Record<string, string> | null;
  /** Só domínios verificados de lojas ativas (RLS). */
  store_domains?: { hostname: string; is_primary: boolean }[];
};

export type Variant = {
  id: string;
  sku: string;
  options: Record<string, string>;
  price_cents: number;
  compare_at_price_cents: number | null;
  stock_on_hand: number;
  stock_reserved: number;
  position: number;
};

export type Product = {
  id: string;
  slug: string;
  name: string;
  brand: string | null;
  description: string | null;
  category_id?: string | null;
  published_at?: string | null;
  product_variants: Variant[];
  product_images: { storage_path: string; alt: string; position: number }[];
};

export type Category = { id: string; slug: string; name: string };

// Só avaliações aprovadas (RLS). O nome do cliente não é público.
export type Review = { product_id: string; rating: number; title: string | null; body: string | null; order_id: string | null };

const STORE_COLUMNS = 'id, slug, name, logo_path, email, phone, settings, legal_name, nif, address, store_domains (hostname, is_primary)';
const PRODUCT_COLUMNS = `id, slug, name, brand, description, category_id, published_at,
  product_variants (id, sku, options, price_cents, compare_at_price_cents, stock_on_hand, stock_reserved, position),
  product_images (storage_path, alt, position)`;

// cache(): layout e página partilham a mesma consulta no mesmo pedido.
export const getStoreBySlug = cache(async (slug: string): Promise<Store | null> => {
  if (!STORE_SLUG_RE.test(slug)) return null;
  const db = publicClient();
  if (!db) return demoStores.find((s) => s.slug.toLowerCase() === slug.toLowerCase()) ?? null;
  // O slug é único sem distinguir maiúsculas; o regex acima exclui % e _ do ilike.
  const { data } = await db.from('stores').select(STORE_COLUMNS).ilike('slug', slug).maybeSingle();
  return data as Store | null;
});

/** Loja pelo domínio próprio verificado (robots.txt e sitemap.xml nesses domínios). */
export const getStoreByDomain = cache(async (hostname: string): Promise<Store | null> => {
  const db = publicClient();
  if (!db) return null;
  const { data } = await db.from('store_domains').select('stores (slug)').eq('hostname', hostname.toLowerCase()).limit(1).maybeSingle();
  const slug = (data?.stores as unknown as { slug: string } | null)?.slug;
  return slug ? getStoreBySlug(slug) : null;
});

/**
 * Endereço oficial da loja (sem "/" no fim): o domínio próprio principal, se existir, senão
 * SITE_URL/<slug>. Usado no URL canónico e no sitemap, para os motores de busca não verem
 * a mesma loja em dois endereços como conteúdo duplicado.
 */
export function storeOrigin(store: Store): string {
  const domain = store.store_domains?.find((d) => d.is_primary)?.hostname;
  return domain ? `https://${domain}` : `${(process.env.SITE_URL ?? 'http://localhost:3000').replace(/\/$/, '')}/${store.slug}`;
}

export async function listStores(): Promise<Store[]> {
  const db = publicClient();
  if (!db) return demoStores;
  const { data } = await db.from('stores').select(STORE_COLUMNS).order('name');
  return (data ?? []) as Store[];
}

// cache(): a montra, a página de produto e o layout reutilizam a mesma consulta no mesmo pedido.
export const listProducts = cache(async (storeId: string): Promise<Product[]> => {
  const db = publicClient();
  if (!db) return demoProducts[storeId] ?? [];
  const { data } = await db
    .from('products')
    .select(PRODUCT_COLUMNS)
    .eq('store_id', storeId)
    .order('published_at', { ascending: false });
  return (data ?? []) as Product[];
});

export function homeBannerProducts(products: Product[]) {
  const onSale = products.filter((p) => discountPct(p) > 0);
  const heroPicks = products
    .filter((p) => p.product_images.length && p.product_variants.some((v) => available(v) > 0))
    .sort((a, b) => discountPct(b) - discountPct(a))
    .slice(0, 3);
  const promo = onSale.find((p) => p.product_images.length);
  return { heroPicks, onSale, maxDiscount: Math.max(0, ...onSale.map(discountPct)),
    promoImage: promo && sortedImages(promo)[0].storage_path, hasNew: products.some((p) => isNew(p)) };
}

export async function getProduct(storeId: string, slug: string): Promise<Product | null> {
  const db = publicClient();
  if (!db) return demoProducts[storeId]?.find((p) => p.slug === slug) ?? null;
  const { data } = await db
    .from('products')
    .select(PRODUCT_COLUMNS)
    .eq('store_id', storeId)
    .eq('slug', slug)
    .maybeSingle();
  return data as Product | null;
}

export const listCategories = cache(async (storeId: string): Promise<Category[]> => {
  const db = publicClient();
  if (!db) return [];
  const { data } = await db.from('categories').select('id, slug, name').eq('store_id', storeId).order('position');
  return (data ?? []) as Category[];
});

export const listReviews = cache(async (storeId: string): Promise<Review[]> => {
  const db = publicClient();
  if (!db) return [];
  const { data } = await db
    .from('reviews')
    .select('product_id, rating, title, body, order_id')
    .eq('store_id', storeId)
    .order('created_at', { ascending: false })
    .limit(300);
  return (data ?? []) as Review[];
});

// Prefixo dos links internos da loja (ver proxy.ts).
export async function storeBase(slug: string): Promise<string> {
  return (await headers()).get(STORE_BASE_HEADER) ?? `/${slug}`;
}

// ---------------------------------------------------------------- Pesquisa e ordenação da montra
const fold = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Pesquisa sem acentos nem maiúsculas no nome, marca, descrição e opções das variantes. */
export function searchProducts(products: Product[], query: string): Product[] {
  const terms = fold(query).split(/\s+/).filter(Boolean);
  if (!terms.length) return products;
  return products.filter((p) => {
    const text = fold([p.name, p.brand, p.description, ...p.product_variants.flatMap((v) => Object.values(v.options))].join(' '));
    return terms.every((t) => text.includes(t));
  });
}

export const SORTS = {
  recentes: 'Novidades',
  'preco-asc': 'Preço: mais baixo',
  'preco-desc': 'Preço: mais alto',
  promocoes: 'Maior desconto',
} as const;
export type SortId = keyof typeof SORTS;

export function sortProducts(products: Product[], sort: string | undefined): Product[] {
  const price = (p: Product) => fromPrice(p)?.price_cents ?? 0;
  const inStock = (p: Product) => (p.product_variants.some((v) => available(v) > 0) ? 0 : 1);
  const list = [...products];
  if (sort === 'preco-asc') list.sort((a, b) => price(a) - price(b));
  else if (sort === 'preco-desc') list.sort((a, b) => price(b) - price(a));
  else if (sort === 'promocoes') list.sort((a, b) => discountPct(b) - discountPct(a));
  // Esgotados vão para o fim em qualquer ordenação (sort é estável).
  return list.sort((a, b) => inStock(a) - inStock(b));
}

// ---------------------------------------------------------------- Filtros da montra
export type Filters = { min: number | null; max: number | null; stock: boolean; options: Record<string, string[]>; active: boolean };
export type Facets = { options: { key: string; values: string[] }[]; minPrice: number; maxPrice: number };

/** ?min=10&max=50&stock=1&o=Tamanho:M&o=Cor:Azul (preços em euros). */
export function parseFilters(q: { min?: string; max?: string; stock?: string; o?: string | string[] }): Filters {
  const euros = (v?: string) => (v && /^\d{1,6}([.,]\d{1,2})?$/.test(v.trim()) ? Math.round(parseFloat(v.replace(',', '.')) * 100) : null);
  const options: Record<string, string[]> = {};
  for (const raw of ([] as string[]).concat(q.o ?? []).slice(0, 30)) {
    const i = raw.indexOf(':');
    if (i <= 0) continue;
    const key = raw.slice(0, i).trim(); const value = raw.slice(i + 1).trim();
    if (key && value) (options[key] ??= []).push(value);
  }
  const min = euros(q.min); const max = euros(q.max); const stock = q.stock === '1';
  return { min, max, stock, options, active: min != null || max != null || stock || Object.keys(options).length > 0 };
}

/** Opções filtráveis (ex.: Tamanho, Cor) e intervalo de preços dos produtos mostrados. */
export function filterFacets(products: Product[]): Facets {
  const map = new Map<string, Set<string>>();
  for (const p of products) for (const v of p.product_variants) for (const [k, val] of Object.entries(v.options ?? {})) {
    if (!map.has(k)) map.set(k, new Set());
    map.get(k)!.add(String(val));
  }
  const prices = products.flatMap((p) => p.product_variants.map((v) => v.price_cents));
  const order = (a: string, b: string) => {
    const sizes = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'];
    const ia = sizes.indexOf(a.toUpperCase()); const ib = sizes.indexOf(b.toUpperCase());
    if (ia >= 0 && ib >= 0) return ia - ib;
    return a.localeCompare(b, 'pt', { numeric: true });
  };
  return {
    options: [...map].filter(([, v]) => v.size > 1 && v.size <= 40).map(([key, v]) => ({ key, values: [...v].sort(order) })).slice(0, 4),
    minPrice: prices.length ? Math.min(...prices) : 0,
    maxPrice: prices.length ? Math.max(...prices) : 0,
  };
}

/** Um produto passa se alguma variante cumprir todas as condições (opções, preço e stock). */
export function applyFilters(products: Product[], f: Filters): Product[] {
  if (!f.active) return products;
  return products.filter((p) => p.product_variants.some((v) =>
    (f.min == null || v.price_cents >= f.min) && (f.max == null || v.price_cents <= f.max) && (!f.stock || available(v) > 0)
    && Object.entries(f.options).every(([k, vals]) => vals.includes(String(v.options?.[k] ?? '')))));
}
