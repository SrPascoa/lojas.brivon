import type { Metadata } from 'next';
import { Minus, Plus, Trash2 } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { formatPrice } from '@/lib/format';
import { getStoreBySlug, storeBase } from '@/lib/stores';
import { assetUrl, isSupabaseConfigured } from '@/lib/supabase';
import { serverClient } from '@/lib/supabase-server';
import { setCartQuantity, type Cart } from '../actions';

export const metadata: Metadata = { title: 'Cesto', robots: { index: false } };

export default async function CartPage({ params }: { params: Promise<{ store: string }> }) {
  const store = await getStoreBySlug((await params).store);
  if (!store) notFound();
  const base = await storeBase(store.slug);

  let cart: Cart = { items: [], count: 0, subtotal_cents: 0, weight_g: 0 };
  let freeOver: number | null = null;
  if (isSupabaseConfigured) {
    const db = await serverClient();
    const [{ data }, { data: threshold }] = await Promise.all([
      db.rpc('cart_get', { p_store_id: store.id }),
      db.rpc('free_shipping_threshold', { p_store_id: store.id }),
    ]);
    if (data) cart = data as Cart;
    freeOver = typeof threshold === 'number' ? threshold : null;
  }
  // "Faltam X € para portes grátis" (limiar do Continente; o checkout confirma pela morada).
  const missing = freeOver != null ? Math.max(0, freeOver - cart.subtotal_cents) : null;
  const problems = cart.items.filter((i) => i.quantity > i.available);

  return (
    <main className="mx-auto max-w-[1100px] px-4 pt-5 pb-8 sm:px-12 sm:pt-8">
      <h1 className="text-2xl font-semibold sm:text-3xl">O seu cesto</h1>
      {cart.items.length === 0 ? (
        <div className="mt-8 rounded-card border border-line bg-surface p-6 text-center sm:p-10">
          <p className="text-lg font-semibold">O cesto está vazio</p>
          <Link href={base || '/'} className="mt-4 inline-block rounded-lg bg-ink px-5 py-3 text-sm font-semibold text-white">Continuar a comprar</Link>
        </div>
      ) : (
        <div className="mt-4 grid gap-5 sm:mt-6 sm:gap-8 lg:grid-cols-[1fr_340px]">
          <ul className="divide-y divide-line rounded-card border border-line bg-surface">
            {cart.items.map((i) => {
              const img = assetUrl(i.image);
              const label = Object.values(i.options ?? {}).join(' · ');
              return (
                <li key={i.item_id} className="flex gap-3 p-3.5 sm:gap-4 sm:p-4">
                  <Link href={`${base}/produto/${i.slug}`} className="size-20 shrink-0 overflow-hidden sm:size-24 rounded-lg bg-canvas">
                    {img && <Image src={img} alt={i.name} width={96} height={96} className="size-full object-cover" />}
                  </Link>
                  <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
                    <div className="flex justify-between gap-3">
                      <div className="min-w-0">
                        <Link href={`${base}/produto/${i.slug}`} className="font-semibold hover:underline">{i.name}</Link>
                        {label && <p className="text-sm text-muted">{label}</p>}
                        <p className="tnum text-sm text-muted">{formatPrice(i.unit_price_cents)} / un.</p>
                      </div>
                      <p className="tnum font-semibold">{formatPrice(i.line_total_cents)}</p>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex h-11 items-center rounded-lg border border-line-strong">
                        <form action={setCartQuantity.bind(null, store.slug, i.variant_id, i.quantity - 1)}>
                          <button aria-label="Menos" className="flex size-11 items-center justify-center"><Minus className="size-4" /></button>
                        </form>
                        <span className="tnum w-8 text-center text-sm font-semibold">{i.quantity}</span>
                        <form action={setCartQuantity.bind(null, store.slug, i.variant_id, i.quantity + 1)}>
                          <button aria-label="Mais" disabled={i.quantity >= i.available}
                            className="flex size-11 items-center justify-center disabled:opacity-40"><Plus className="size-4" /></button>
                        </form>
                      </div>
                      <form action={setCartQuantity.bind(null, store.slug, i.variant_id, 0)}>
                        <button aria-label={`Remover ${i.name}`} className="-mr-2 flex min-h-11 min-w-11 items-center justify-center gap-1 px-2 text-sm text-muted hover:text-red-700"><Trash2 className="size-4" /> <span className="max-xs:hidden">Remover</span></button>
                      </form>
                    </div>
                    {i.quantity > i.available && (
                      <p className="text-sm font-medium text-red-700">
                        {i.available === 0 ? 'Esgotado: remova este artigo para continuar.' : `Só há ${i.available} disponíveis.`}
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>

          <aside className="h-fit rounded-card border border-line bg-surface p-4 sm:p-5 lg:sticky lg:top-24">
            <h2 className="text-lg font-semibold">Resumo</h2>
            {missing != null && (
              <div className="mt-4 rounded-lg bg-emerald-soft p-3 text-sm text-emerald">
                <p className="font-semibold">{missing > 0 ? <>Faltam <span className="tnum">{formatPrice(missing)}</span> para portes grátis</> : 'Tem portes grátis!'}</p>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-white" role="progressbar" aria-label="Progresso para portes grátis"
                  aria-valuemin={0} aria-valuemax={freeOver!} aria-valuenow={Math.min(cart.subtotal_cents, freeOver!)}>
                  <div className="h-full rounded-full bg-emerald transition-all" style={{ width: `${Math.min(100, (cart.subtotal_cents / freeOver!) * 100)}%` }} />
                </div>
                <p className="mt-1.5 text-xs opacity-80">Portugal Continental, em compras a partir de {formatPrice(freeOver!)}.</p>
              </div>
            )}
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-muted">Artigos ({cart.count})</dt><dd className="tnum">{formatPrice(cart.subtotal_cents)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Portes</dt><dd className="text-muted">calculados no checkout</dd></div>
              <div className="flex justify-between border-t border-line pt-3 text-base font-semibold"><dt>Subtotal</dt><dd className="tnum">{formatPrice(cart.subtotal_cents)}</dd></div>
            </dl>
            <p className="mt-1 text-xs text-muted">IVA incluído</p>
            {problems.length > 0 ? (
              <p className="mt-5 rounded-lg bg-red-50 p-3 text-sm text-red-700">Ajuste as quantidades assinaladas para continuar.</p>
            ) : (
              <Link href={`${base}/checkout`} className="mt-5 flex h-12 items-center justify-center rounded-lg bg-ink font-semibold text-white hover:opacity-90 max-md:hidden">
                Finalizar compra
              </Link>
            )}
            <Link href={base || '/'} className="mt-2 block py-2.5 text-center text-sm text-muted hover:text-ink md:mt-3 md:py-0">Continuar a comprar</Link>
          </aside>
        </div>
      )}

      {/* Telemóvel: o total e o botão de finalizar ficam sempre à mão. */}
      {cart.items.length > 0 && problems.length === 0 && (
        <div data-bottom-bar className="pb-safe sticky bottom-0 z-40 -mx-4 mt-5 -mb-8 flex items-center gap-4 border-t border-line bg-surface/95 px-4 pt-3 backdrop-blur-xl sm:-mx-12 sm:px-12 md:hidden">
          <p className="min-w-0 shrink-0 leading-tight">
            <span className="block text-xs text-muted">Subtotal</span>
            <span className="tnum font-display text-lg font-bold">{formatPrice(cart.subtotal_cents)}</span>
          </p>
          <Link href={`${base}/checkout`} className="flex h-12 flex-1 items-center justify-center rounded-lg bg-ink px-3 text-sm font-semibold text-white">Finalizar compra</Link>
        </div>
      )}
    </main>
  );
}
