'use client';

import { ChevronRight, Heart, Menu, Package, RotateCcw, Search, Tag, UserRound, X } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { SearchBox } from '@/components/store/search-box';
import { cn } from '@/lib/utils';

// Navegação da loja em telemóvel: uma só linha no topo (menu, logótipo, pesquisa, conta, cesto).
// As categorias e as ligações da conta ficam no menu lateral; a pesquisa abre por cima da página.

export type NavCategory = { id: string; name: string; slug: string; image: string | null };
type Common = { home: string; base: string; categories: NavCategory[] };

const iconButton = 'flex size-11 shrink-0 items-center justify-center rounded-lg hover:bg-elevated md:hidden';

/** Cesto, checkout, conta e encomenda: páginas com uma tarefa, sem a barra de pesquisa fixa. */
const useTaskPage = () => /\/(carrinho|checkout|conta|encomenda)(\/|$)/.test(usePathname());

/** <dialog> nativo: prende o foco, fecha com Escape e ao tocar fora; fecha também ao mudar de página. */
function useSheet() {
  const ref = useRef<HTMLDialogElement>(null);
  const path = usePathname();
  useEffect(() => ref.current?.close(), [path]);
  return {
    ref,
    open: () => ref.current?.showModal(),
    close: () => ref.current?.close(),
    onClick: (e: React.MouseEvent) => {
      // Tocar no fundo ou numa ligação fecha (as categorias mudam só o ?categoria=, não o caminho).
      if (e.target === ref.current || (e.target as Element).closest('a')) ref.current?.close();
    },
  };
}

function CategoryRow({ href, name, image }: { href: string; name: string; image?: string | null }) {
  return (
    <Link href={href} className="flex min-h-14 items-center gap-3 px-4 font-medium active:bg-elevated">
      {image !== undefined && (
        <span className="relative size-10 shrink-0 overflow-hidden rounded-lg bg-elevated">
          {image && <Image src={image} alt="" fill sizes="40px" className="object-cover" />}
        </span>
      )}
      <span className="min-w-0 flex-1">{name}</span>
      <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
    </Link>
  );
}

export function MobileMenu({ name, home, base, categories, accounts, signedIn, sale }: Common & {
  name: string; accounts: boolean; signedIn: boolean; /** Há produtos em promoção. */ sale: boolean;
}) {
  const s = useSheet();
  const account = accounts ? (signedIn
    ? [
      { href: '/conta', label: 'A minha conta', icon: UserRound },
      { href: '/conta/encomendas', label: 'Encomendas', icon: Package },
      { href: '/conta/desejos', label: 'Lista de desejos', icon: Heart },
    ]
    : [{ href: '/conta', label: 'Entrar ou criar conta', icon: UserRound }]) : [];
  return (
    <>
      <button type="button" onClick={s.open} aria-label="Abrir menu" aria-haspopup="dialog" className={iconButton}>
        <Menu className="size-6" strokeWidth={1.75} aria-hidden />
      </button>
      <dialog ref={s.ref} onClick={s.onClick} aria-label={`Menu de ${name}`}
        className="fixed inset-y-0 right-auto left-0 m-0 h-dvh max-h-none w-[min(86vw,360px)] max-w-none flex-col bg-surface text-ink transition-transform duration-200 backdrop:bg-ink/50 open:flex motion-safe:starting:open:-translate-x-full md:open:hidden">
        <div className="flex min-h-14 shrink-0 items-center justify-between border-b border-line pt-[env(safe-area-inset-top)] pr-1.5 pl-4">
          <span className="truncate font-display text-lg font-bold tracking-tight">{name}</span>
          <button type="button" onClick={s.close} aria-label="Fechar menu" className={iconButton}><X className="size-6" strokeWidth={1.75} aria-hidden /></button>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <nav aria-label="Categorias">
            <ul className="divide-y divide-elevated">
              <li><CategoryRow href={`${home}#produtos`} name="Ver tudo" /></li>
              {sale && (
                <li>
                  <Link href={`${home}?promo=1#produtos`} className="flex min-h-14 items-center gap-3 px-4 font-semibold text-red-600 active:bg-elevated">
                    <Tag className="size-5" aria-hidden /> Promoções
                  </Link>
                </li>
              )}
              {categories.map((c) => <li key={c.id}><CategoryRow href={`${home}?categoria=${c.slug}#produtos`} name={c.name} image={c.image} /></li>)}
            </ul>
          </nav>
          <ul className="border-t-8 border-elevated pt-2 text-sm">
            {[...account, { href: '/termos#devolucoes', label: 'Trocas e devoluções', icon: RotateCcw }].map(({ href, label, icon: Icon }) => (
              <li key={href}>
                <Link href={`${base}${href}`} className="flex min-h-12 items-center gap-3 px-4 active:bg-elevated">
                  <Icon className="size-5 text-muted" strokeWidth={1.75} aria-hidden /> {label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </dialog>
    </>
  );
}

/** Lupa que abre a pesquisa em ecrã inteiro. Com rowOnPage (mercado), só onde não há barra de pesquisa na página. */
export function MobileSearch({ home, base, categories, rowOnPage }: Common & { rowOnPage: boolean }) {
  const s = useSheet();
  const task = useTaskPage();
  if (rowOnPage && !task) return null;
  return (
    <>
      <button type="button" onClick={s.open} aria-label="Pesquisar" aria-haspopup="dialog" className={iconButton}>
        <Search className="size-[22px]" strokeWidth={1.75} aria-hidden />
      </button>
      <dialog ref={s.ref} onClick={s.onClick} aria-label="Pesquisar na loja"
        className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none bg-surface text-ink md:open:hidden">
        <div className="flex items-center gap-1 border-b border-line pt-[calc(0.375rem+env(safe-area-inset-top))] pr-1.5 pb-1.5 pl-4">
          <SearchBox action={`${home}#produtos`} base={base} suggestUrl={`${base}/sugestoes`} />
          <button type="button" onClick={s.close} aria-label="Fechar pesquisa" className={iconButton}><X className="size-6" strokeWidth={1.75} aria-hidden /></button>
        </div>
        {categories.length > 0 && (
          <nav aria-label="Categorias" className="pt-5">
            <p className="px-4 pb-1 text-xs font-semibold tracking-wide text-muted uppercase">Categorias</p>
            <ul className="divide-y divide-elevated">
              {categories.map((c) => <li key={c.id}><CategoryRow href={`${home}?categoria=${c.slug}#produtos`} name={c.name} image={c.image} /></li>)}
            </ul>
          </nav>
        )}
      </dialog>
    </>
  );
}

/** Barra de pesquisa sempre visível (modelo Mercado), só nas páginas de compra. */
export function MobileSearchRow({ home, base, className }: { home: string; base: string; className?: string }) {
  if (useTaskPage()) return null;
  return (
    <div className={cn('relative z-30 border-b border-line bg-surface px-4 py-2.5 sm:px-12 md:hidden', className)}>
      <SearchBox action={`${home}#produtos`} base={base} suggestUrl={`${base}/sugestoes`} />
    </div>
  );
}
