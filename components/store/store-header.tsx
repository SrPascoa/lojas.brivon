import { Heart, ShoppingBag, UserRound } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { MobileMenu, MobileSearch, MobileSearchRow, type NavCategory } from '@/components/store/mobile-nav';
import { SearchBox } from '@/components/store/search-box';
import type { TemplateParts } from '@/lib/verticals';

type Props = {
  variant: TemplateParts['header'];
  name: string;
  logo: string | null;
  home: string;
  base: string;
  categories: NavCategory[];
  /** Há produtos em promoção (entrada própria no menu do telemóvel). */
  sale: boolean;
  accounts: boolean;
  signedIn: boolean;
  cartCount: number;
};

// Cabeçalho da loja, numa de três variantes (lib/verticals.ts → TEMPLATES):
//   standard: logótipo à esquerda, pesquisa e ações à direita, categorias por baixo.
//   centered: logótipo ao centro, menu centrado em maiúsculas (boutique).
//   market:   pesquisa larga ao centro e barra de categorias escura (mercado).
// Em telemóvel é uma só linha presa ao topo (menu, logótipo, pesquisa, conta e cesto): as categorias
// ficam no menu lateral (mobile-nav.tsx). Só o mercado mostra também a barra de pesquisa.
export function StoreHeader(p: Props) {
  const search = <SearchBox action={`${p.home}#produtos`} base={p.base} suggestUrl={`${p.base}/sugestoes`} />;
  const menu = <MobileMenu name={p.name} home={p.home} base={p.base} categories={p.categories} accounts={p.accounts} signedIn={p.signedIn} sale={p.sale} />;

  if (p.variant === 'centered') {
    return (
      <header className="store-header z-40 border-b border-line bg-canvas/90 backdrop-blur-xl max-md:contents md:sticky md:top-0">
        <div className="mx-auto grid h-14 w-full max-w-[1360px] grid-cols-[1fr_minmax(0,auto)_1fr] items-center gap-1 px-4 sm:px-12 md:h-24 md:grid-cols-[1fr_auto_1fr] md:gap-4 max-md:sticky max-md:top-0 max-md:z-40 max-md:border-b max-md:border-line max-md:bg-canvas/95 max-md:backdrop-blur-xl">
          <div className="flex max-md:-ml-2.5 md:max-w-[260px]">
            {menu}
            <MobileSearch home={p.home} base={p.base} categories={p.categories} rowOnPage={false} />
            <div className="hidden w-full md:block">{search}</div>
          </div>
          <Link href={p.home} className="flex min-h-11 min-w-0 items-center justify-center gap-2 md:gap-3">
            {p.logo && <Image src={p.logo} alt="" width={240} height={72} style={{ width: "auto" }} className="h-9 w-auto max-w-[28vw] shrink-0 object-contain md:h-16 md:max-w-[220px]" priority />}
            <span className="font-display font-bold tracking-tight max-md:line-clamp-2 max-md:text-[clamp(0.9375rem,4.6vw,1.125rem)] max-md:leading-[1.1] md:truncate md:text-2xl">{p.name}</span>
          </Link>
          <Actions {...p} className="justify-self-end" iconsOnly />
        </div>
        {p.categories.length > 0 && (
          <nav aria-label="Categorias" className="border-t border-line max-md:hidden">
            <ul className="scroll-row mx-auto flex max-w-[1360px] gap-6 px-4 text-xs font-semibold uppercase tracking-[0.18em] sm:[justify-content:safe_center] sm:px-12 md:py-3">
              <li><Link href={`${p.home}#produtos`} className="block whitespace-nowrap py-3.5 md:py-1 hover:text-emerald">Tudo</Link></li>
              {p.categories.map((c) => (
                <li key={c.id}>
                  <Link href={`${p.home}?categoria=${c.slug}#produtos`} className="block whitespace-nowrap py-3.5 md:py-1 text-muted hover:text-ink">{c.name}</Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </header>
    );
  }

  if (p.variant === 'market') {
    return (
      <header className="store-header z-40 border-b border-line bg-surface max-md:contents md:sticky md:top-0">
        <div className="mx-auto flex h-14 w-full max-w-[1360px] items-center gap-1 px-4 max-sm:pl-1.5 sm:px-12 md:h-20 md:gap-8 max-md:sticky max-md:top-0 max-md:z-40 max-md:border-b max-md:border-line max-md:bg-surface">
          {menu}
          <Logo {...p} />
          <div className="hidden flex-1 md:block">{search}</div>
          <Actions {...p} className="ml-auto md:ml-0" search={<MobileSearch home={p.home} base={p.base} categories={p.categories} rowOnPage />} />
        </div>
        <MobileSearchRow home={p.home} base={p.base} />
        {p.categories.length > 0 && (
          <nav aria-label="Categorias" className="bg-ink text-white max-md:hidden">
            <ul className="scroll-row mx-auto flex max-w-[1360px] gap-1 px-1 text-sm font-semibold sm:px-12">
              <li><Link href={`${p.home}#produtos`} className="block whitespace-nowrap px-3 py-3 hover:bg-white/10">Todas as categorias</Link></li>
              {p.categories.map((c) => (
                <li key={c.id}>
                  <Link href={`${p.home}?categoria=${c.slug}#produtos`} className="block whitespace-nowrap px-3 py-3 text-white/80 hover:bg-white/10 hover:text-white">{c.name}</Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </header>
    );
  }

  return (
    <header className="store-header z-40 border-b border-line bg-canvas/90 backdrop-blur-xl max-md:contents md:sticky md:top-0">
      <div className="mx-auto flex h-14 w-full max-w-[1360px] items-center gap-1 px-4 max-sm:pl-1.5 sm:px-12 md:h-20 md:gap-4 max-md:sticky max-md:top-0 max-md:z-40 max-md:border-b max-md:border-line max-md:bg-canvas/95 max-md:backdrop-blur-xl">
        {menu}
        <Logo {...p} />
        <div className="ml-auto hidden w-full max-w-sm md:block">{search}</div>
        <Actions {...p} className="ml-auto md:ml-0" search={<MobileSearch home={p.home} base={p.base} categories={p.categories} rowOnPage={false} />} />
      </div>
      {p.categories.length > 0 && (
        <nav aria-label="Categorias" className="border-t border-line max-md:hidden">
          <ul className="scroll-row mx-auto flex max-w-[1360px] gap-1 px-1 text-sm font-medium sm:px-12 md:py-2">
            <li><Link href={`${p.home}#produtos`} className="block whitespace-nowrap rounded-full px-3 py-3 md:py-1.5 hover:bg-elevated">Tudo</Link></li>
            {p.categories.map((c) => (
              <li key={c.id}>
                <Link href={`${p.home}?categoria=${c.slug}#produtos`} className="block whitespace-nowrap rounded-full px-3 py-3 md:py-1.5 text-muted hover:bg-elevated hover:text-ink">
                  {c.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </header>
  );
}

function Logo({ home, logo, name }: Props) {
  return (
    <Link href={home} className="flex min-h-11 min-w-0 items-center gap-2.5 md:gap-3">
      {/* Logótipos quadrados ou largos: altura fixa, largura limitada; o nome fica sempre visível. */}
      {logo && <Image src={logo} alt="" width={240} height={72} style={{ width: "auto" }} className="h-9 w-auto max-w-[30vw] shrink-0 object-contain md:h-[72px] md:max-w-[240px]" priority />}
      <span className="font-display font-bold tracking-tight max-md:line-clamp-2 max-md:text-[clamp(0.9375rem,4.6vw,1.125rem)] max-md:leading-[1.1] md:truncate md:text-xl">{name}</span>
    </Link>
  );
}

/** Lista de desejos, conta e cesto. Com iconsOnly, os rótulos ficam só para leitores de ecrã. */
function Actions({ base, accounts, signedIn, cartCount, className = '', iconsOnly, search }: Props & {
  className?: string; iconsOnly?: boolean; /** Lupa do telemóvel. */ search?: React.ReactNode;
}) {
  const label = iconsOnly ? 'sr-only' : 'hidden sm:inline';
  return (
    <div className={`flex shrink-0 items-center max-md:-mr-2.5 md:gap-1 ${className}`}>
      {search}
      {accounts && signedIn && (
        <Link href={`${base}/conta/desejos`} aria-label="Lista de desejos" className="hidden items-center rounded-lg p-2 hover:bg-elevated sm:flex">
          <Heart className="size-5" aria-hidden />
        </Link>
      )}
      {accounts && (
        <Link href={`${base}/conta`} className="flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-lg text-sm font-semibold hover:bg-elevated max-[359px]:hidden sm:px-3"
          aria-label={signedIn ? 'A minha conta' : 'Entrar ou criar conta'}>
          <UserRound className="size-[22px] md:size-5" strokeWidth={1.75} aria-hidden />
          <span className={label}>{signedIn ? 'Conta' : 'Entrar'}</span>
        </Link>
      )}
      <Link href={`${base}/carrinho`} className="relative flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-lg text-sm font-semibold hover:bg-elevated sm:px-3"
        aria-label={`Cesto, ${cartCount} ${cartCount === 1 ? 'artigo' : 'artigos'}`}>
        <ShoppingBag className="size-[22px] md:size-5" strokeWidth={1.75} aria-hidden />
        <span className={label}>Cesto</span>
        {cartCount > 0 && (
          <span className={`flex min-w-5 items-center justify-center rounded-full bg-emerald px-1.5 text-[11px] font-bold text-white ${iconsOnly ? 'absolute right-0 top-0' : 'max-sm:absolute max-sm:right-0 max-sm:top-0'}`}>{cartCount}</span>
        )}
      </Link>
    </div>
  );
}
