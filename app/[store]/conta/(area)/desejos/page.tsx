import { Heart } from 'lucide-react';
import Link from 'next/link';
import { ProductCard } from '@/components/store/product-card';
import { WishlistButton } from '@/components/store/wishlist-button';
import { myWishlist, requireCustomer } from '@/lib/customer-auth';
import { listProducts } from '@/lib/stores';
import { storeTheme } from '@/lib/verticals';
import { PageTitle } from '../../ui';

export default async function WishlistPage({ params }: { params: Promise<{ store: string }> }) {
  const me = await requireCustomer((await params).store, '/conta/desejos');
  const [ids, products] = await Promise.all([myWishlist(me.store.id), listProducts(me.store.id)]);
  // Só produtos ainda publicados, pela ordem em que foram guardados.
  const saved = ids.map((id) => products.find((p) => p.id === id)).filter((p) => p !== undefined);
  const { aspect, layout } = storeTheme(me.store.settings);

  return (
    <>
      <PageTitle title="Lista de desejos" text={saved.length ? `${saved.length} ${saved.length === 1 ? 'produto guardado' : 'produtos guardados'}` : undefined} />
      {saved.length === 0 ? (
        <div className="rounded-card border border-line bg-surface p-6 text-center sm:p-10">
          <Heart className="mx-auto size-10 text-muted" aria-hidden />
          <p className="mt-3 font-semibold">A sua lista está vazia</p>
          <p className="mt-1 text-sm text-muted">Toque no coração de um produto para o guardar aqui.</p>
          <Link href={me.base || '/'} className="mt-5 inline-block rounded-lg bg-ink px-5 py-3 text-sm font-semibold text-white">Explorar produtos</Link>
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-x-3 gap-y-6 sm:gap-4 md:grid-cols-3">
          {saved.map((p) => (
            <li key={p.id} className="relative">
              <ProductCard product={p} href={`${me.base}/produto/${p.slug}`} aspect={aspect} variant={layout.card} />
              <div className="absolute top-1.5 right-1.5 z-10 sm:top-3 sm:right-3">
                <WishlistButton slug={me.store.slug} productId={p.id} saved compact />
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
