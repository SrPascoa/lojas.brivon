import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { MessageCircle } from 'lucide-react';
import { Announcement } from '@/components/store/announcement';
import { CookieConsent, CookieSettingsLink } from '@/components/store/consent';
import { FooterGroup } from '@/components/store/footer-group';
import { UtmCapture } from '@/components/store/utm-capture';
import { StoreHeader } from '@/components/store/store-header';
import { availablePaymentMethods } from '@/lib/integrations';
import { getStoreAccess } from '@/lib/plans';
import { discountPct, getStoreBySlug, listCategories, listProducts, sortedImages, storeBase } from '@/lib/stores';
import { assetUrl, isSupabaseConfigured } from '@/lib/supabase';
import { serverClient } from '@/lib/supabase-server';
import { storeTheme, whatsappLink } from '@/lib/verticals';

type Props = { params: Promise<{ store: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const store = await getStoreBySlug((await params).store);
  if (!store) return {};
  const logo = assetUrl(store.logo_path);
  return {
    title: { default: store.name, template: `%s · ${store.name}` },
    description: store.settings.hero_text || store.settings.tagline,
    icons: logo ? { icon: logo } : undefined,
    openGraph: { siteName: store.name, locale: 'pt_PT', type: 'website', images: logo ? [logo] : undefined },
  };
}

export default async function StoreLayout({ children, params }: Props & { children: React.ReactNode }) {
  const store = await getStoreBySlug((await params).store);
  if (!store) notFound();
  const theme = storeTheme(store.settings);
  const [base, categories, products, methods, access] = await Promise.all([
    storeBase(store.slug), listCategories(store.id), listProducts(store.id), availablePaymentMethods(store.id), getStoreAccess(store.id),
  ]);
  // Sem plano Brivon pago (experiência terminada ou subscrição cancelada): a loja fica fechada ao público.
  if (!access.open) {
    return (
      <main style={theme.style} className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
        <p className="font-display text-3xl font-bold">{store.name}</p>
        <p className="mt-3 max-w-md text-muted">A loja está temporariamente indisponível. Volte em breve.</p>
        {store.email && <a href={`mailto:${store.email}`} className="mt-6 text-sm font-semibold underline">{store.email}</a>}
      </main>
    );
  }
  const home = base || '/';
  const logo = assetUrl(store.logo_path);
  let cartCount = 0;
  let signedIn = false;
  if (isSupabaseConfigured) {
    const db = await serverClient();
    const [{ data }, { data: claims }] = await Promise.all([db.rpc('cart_get', { p_store_id: store.id }), db.auth.getClaims()]);
    cartCount = (data as { count?: number } | null)?.count ?? 0;
    signedIn = Boolean(claims?.claims && !claims.claims.is_anonymous);
  }

  // Menu: só categorias com produtos publicados.
  const navCategories = categories.filter((c) => products.some((p) => p.category_id === c.id)).slice(0, 8).map(({ id, name, slug }) => {
    const cover = products.find((p) => p.category_id === id && p.product_images.length);
    return { id, name, slug, image: cover ? assetUrl(sortedImages(cover)[0].storage_path) : null };
  });
  const paymentBadges = [
    ...(methods.some((m) => m.method === 'mbway') ? ['MB WAY'] : []),
    ...(methods.some((m) => m.method === 'multibanco') ? ['Multibanco'] : []),
    ...(methods.some((m) => m.method === 'card') ? ['Visa', 'Mastercard', 'Apple Pay', 'Google Pay'] : []),
  ];
  const s = store.settings;
  const whatsapp = whatsappLink(s.whatsapp);
  const socials = [
    { href: s.instagram_url, label: 'Instagram' },
    { href: s.facebook_url, label: 'Facebook' },
    { href: s.tiktok_url, label: 'TikTok' },
    { href: whatsapp, label: 'WhatsApp' },
  ].filter((x): x is { href: string; label: string } => Boolean(x.href));
  const company = (store.legal_name || store.name).replace(/\.$/, '');
  // Pixels de medição só nos planos que os incluem.
  const trackers = access.features.includes('marketing_pixels') && Boolean(s.ga4_id || s.google_ads_id || s.meta_pixel_id);

  return (
    <div style={theme.style} className="flex min-h-dvh flex-col">
      {s.free_shipping_banner && <Announcement text={s.free_shipping_banner} />}
      <StoreHeader variant={theme.layout.header} name={store.name} logo={logo} home={home} base={base} categories={navCategories}
        accounts={isSupabaseConfigured} signedIn={signedIn} cartCount={cartCount} sale={products.some((p) => discountPct(p) > 0)} />

      <UtmCapture />
      {trackers && (
        <CookieConsent slug={store.slug} storeId={store.id} privacyHref={`${base}/privacidade#cookies`}
          ids={{ ga4: s.ga4_id, ads: s.google_ads_id, pixel: s.meta_pixel_id }} />
      )}
      <div className="flex-1">{children}</div>

      {whatsapp && (
        <a href={whatsapp} target="_blank" rel="noopener" aria-label="Falar connosco no WhatsApp"
          className="bottom-float fixed right-4 z-40 flex size-14 items-center justify-center rounded-full bg-[#1f8f4e] text-white shadow-lift transition hover:scale-105 sm:right-6">
          <MessageCircle className="size-6" aria-hidden />
        </a>
      )}

      <footer className="mt-12 bg-ink sm:mt-20 text-white/70">
        <div className="mx-auto grid max-w-[1360px] px-4 py-8 sm:grid-cols-2 sm:gap-10 sm:py-14 sm:px-12 lg:grid-cols-4">
          <div className="border-white/15 max-sm:border-b max-sm:pb-7 lg:col-span-2">
            <p className="font-display text-xl font-bold text-white">{store.name}</p>
            {s.tagline && <p className="mt-2 max-w-sm text-sm">{s.tagline}</p>}
            {socials.length > 0 && (
              <p className="mt-5 flex flex-wrap gap-3 text-sm font-semibold">
                {socials.map((x) => (
                  <a key={x.label} href={x.href} target="_blank" rel="noopener" className="rounded-full border border-white/20 px-4 py-2.5 transition md:py-2 hover:border-white hover:text-white">{x.label}</a>
                ))}
              </p>
            )}
          </div>
          <nav aria-label="Ajuda">
            <FooterGroup title="Ajuda">
              {isSupabaseConfigured && <li><Link href={`${base}/conta`} className="hover:text-white">As minhas encomendas</Link></li>}
              <li><Link href={`${base}/carrinho`} className="hover:text-white">O meu cesto</Link></li>
              <li><Link href={`${base}/termos`} className="hover:text-white">Termos e condições</Link></li>
              <li><Link href={`${base}/termos#devolucoes`} className="hover:text-white">Trocas e devoluções</Link></li>
              <li><Link href={`${base}/privacidade`} className="hover:text-white">Privacidade</Link></li>
              {trackers && <li><CookieSettingsLink className="hover:text-white" /></li>}
              <li><a href="https://www.livroreclamacoes.pt" className="hover:text-white" rel="noopener" target="_blank">Livro de Reclamações</a></li>
            </FooterGroup>
          </nav>
          <FooterGroup title="Contactos">
            {store.email && <li><a href={`mailto:${store.email}`} className="hover:text-white">{store.email}</a></li>}
            {store.phone && <li><a href={`tel:${store.phone.replace(/\s/g, '')}`} className="hover:text-white">{store.phone}</a></li>}
            {store.address?.city && <li className="max-sm:py-2.5">{[store.address.line1, `${store.address.postal_code ?? ''} ${store.address.city}`.trim()].filter(Boolean).join(', ')}</li>}
          </FooterGroup>
        </div>
        <div className="border-t border-white/10">
          <div className={`mx-auto flex max-w-[1360px] flex-col gap-3 px-4 py-5 text-xs sm:flex-row sm:items-center sm:justify-between sm:px-12 ${whatsapp ? 'max-sm:pb-24' : ''}`}>
            <p>© {new Date().getFullYear()} {company}{store.nif ? ` · NIF ${store.nif}` : ''}. Preços com IVA incluído.</p>
            {paymentBadges.length > 0 && (
              <ul className="flex flex-wrap gap-2" aria-label="Métodos de pagamento">
                {paymentBadges.map((m) => <li key={m} className="rounded-md bg-white/10 px-2 py-1 font-semibold text-white/80">{m}</li>)}
              </ul>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
