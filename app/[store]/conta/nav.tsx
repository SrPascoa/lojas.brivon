'use client';

import { ChevronLeft, ChevronRight, Heart, LayoutDashboard, MapPin, Package, ShieldCheck, UserRound } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';

const ITEMS = [
  { href: '', label: 'Resumo', icon: LayoutDashboard },
  { href: '/encomendas', label: 'Encomendas', icon: Package },
  { href: '/desejos', label: 'Lista de desejos', icon: Heart },
  { href: '/moradas', label: 'Moradas', icon: MapPin },
  { href: '/dados', label: 'Dados e segurança', icon: UserRound },
  { href: '/privacidade', label: 'Privacidade', icon: ShieldCheck },
];

export function AccountNav({ base, counts }: { base: string; counts: { orders: number; wishlist: number } }) {
  const path = usePathname();
  const root = `${base}/conta`;
  // Num domínio próprio o caminho no browser não tem o slug: compara só o fim.
  const current = path.replace(/\/$/, '').match(/\/conta(\/.*)?$/)?.[1] ?? '';
  // Em telemóvel a faixa desliza: mostra sempre o separador da página atual.
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = nav.current, active = el?.querySelector<HTMLElement>('[aria-current]');
    if (el && active) el.scrollLeft += active.getBoundingClientRect().left - el.getBoundingClientRect().left - parseFloat(getComputedStyle(el).paddingLeft);
  }, [current]);
  return (
    <>
    {/* Em telemóvel: cada secção volta à lista da conta (o detalhe de uma encomenda tem a sua própria ligação). */}
    {current && !/^\/encomendas\/./.test(current) && (
      <Link href={root} className="-ml-1.5 flex min-h-11 items-center gap-1 justify-self-start text-sm font-medium text-muted hover:text-ink md:hidden">
        <ChevronLeft className="size-5" aria-hidden /> A minha conta
      </Link>
    )}
    <nav ref={nav} aria-label="Conta" className="scroll-row -mx-4 px-4 max-md:hidden sm:-mx-12 sm:px-12 lg:mx-0 lg:px-0">
      <ul className="flex gap-1 lg:flex-col">
        {ITEMS.map(({ href, label, icon: Icon }) => {
          const active = href === '' ? current === '' : current.startsWith(href);
          const count = href === '/encomendas' ? counts.orders : href === '/desejos' ? counts.wishlist : 0;
          return (
            <li key={href}>
              <Link href={`${root}${href}`} aria-current={active ? 'page' : undefined}
                className={cn('flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-3 text-sm font-medium transition lg:gap-3 lg:py-2.5',
                  active ? 'bg-ink text-white' : 'text-muted hover:bg-elevated hover:text-ink')}>
                <Icon className="size-4 shrink-0" aria-hidden />
                <span className="flex-1">{label}</span>
                {count > 0 && (
                  <span className={cn('rounded-full px-2 text-xs font-semibold', active ? 'bg-white/20' : 'bg-elevated text-ink')}>{count}</span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
    </>
  );
}

/** Página principal da conta em telemóvel: lista simples com todas as secções. */
export function AccountMenu({ base, info }: { base: string; /** Texto à direita, por secção. */ info: Record<string, string | number> }) {
  return (
    <nav aria-label="Secções da conta" className="-mx-4 mb-6 border-y border-line bg-surface sm:-mx-12 md:hidden">
      <ul className="divide-y divide-line">
        {ITEMS.slice(1).map(({ href, label, icon: Icon }) => (
          <li key={href}>
            <Link href={`${base}/conta${href}`} className="flex min-h-14 items-center gap-3 px-4 active:bg-elevated sm:px-12">
              <Icon className="size-5 shrink-0" strokeWidth={1.75} aria-hidden />
              <span className="min-w-0 flex-1 font-medium">{label}</span>
              {Boolean(info[href]) && <span className="tnum shrink-0 text-sm text-muted">{info[href]}</span>}
              <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
