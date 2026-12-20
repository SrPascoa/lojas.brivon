'use client';

import {
  BadgeCheck, Bell, ChevronDown, CreditCard, ExternalLink, LayoutDashboard, LogOut, Megaphone, Menu, Package, Search, Settings,
  ShoppingCart, Star, Store, TicketPercent, Truck, Undo2, Users, Wallet, X, type LucideIcon,
} from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { BrivonLogo } from '@/components/brivon-logo';
import { cn } from '@/lib/utils';

const ICONS: Record<string, LucideIcon> = {
  dashboard: LayoutDashboard, products: Package, orders: ShoppingCart, customers: Users, reviews: Star,
  promotions: TicketPercent, marketing: Megaphone, finance: Wallet, shipping: Truck, settings: Settings, returns: Undo2,
  plan: BadgeCheck,
};

export type NavItem = { href: string; label: string; icon: keyof typeof ICONS | string; badge?: number };
export type Notification = { href: string; title: string; detail: string; tone: 'orange' | 'blue' | 'emerald' | 'amber' };

const TONES = {
  orange: 'bg-orange-50 text-brivon-orange', blue: 'bg-sky-50 text-brivon-blue',
  emerald: 'bg-emerald-soft text-emerald', amber: 'bg-amber-soft text-amber',
};

export function PanelShell({
  base, store, user, nav, notifications, showPaymentsPromo, signOut, publish, children,
}: {
  base: string;
  store: { name: string; slug: string; logo: string | null; status: string };
  user: { email: string; role: string };
  nav: NavItem[];
  notifications: Notification[];
  showPaymentsPromo: boolean;
  signOut: () => Promise<void>;
  /** Só para o owner: publica a loja em rascunho. */
  publish?: () => Promise<void>;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);

  // Menu aberto: a página por trás não desliza e a tecla Escape fecha.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = ''; document.removeEventListener('keydown', onKey); };
  }, [open]);

  // Notificações e conta: tocar fora fecha.
  const menus = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      menus.current?.querySelectorAll('details[open]').forEach((d) => { if (!d.contains(e.target as Node)) d.removeAttribute('open'); });
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, []);

  const isActive = (href: string) => (href === base ? pathname === base : pathname.startsWith(href));

  // Barra inferior do telemóvel: as secções do dia a dia a que o papel tem acesso, mais o menu completo.
  const tabs = ['dashboard', 'orders', 'products', 'customers', 'reviews', 'settings']
    .flatMap((icon) => nav.filter((n) => n.icon === icon)).slice(0, 4);
  const inTabs = tabs.some((t) => isActive(t.href));

  const sidebar = (
    <div className="flex h-full flex-col bg-[linear-gradient(180deg,#0b1224_0%,#111b3a_55%,#1a1442_100%)] text-white">
      <div className="flex items-center gap-3 pt-[calc(1.5rem+env(safe-area-inset-top))] pr-14 pb-5 pl-5 lg:pr-5">
        <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white">
          {store.logo
            ? <Image src={store.logo} alt="" width={44} height={44} className="size-11 object-contain p-1" />
            : <Store className="size-6 text-ink" aria-hidden />}
        </span>
        <div className="min-w-0">
          <p className="truncate font-display text-base font-bold">{store.name}</p>
          <p className="text-xs text-white/60">Centro de gestão</p>
        </div>
      </div>

      <nav aria-label="Gestão da loja" className="flex-1 space-y-1 overflow-y-auto overscroll-contain px-3">
        {nav.map((item) => {
          const Icon = ICONS[item.icon] ?? LayoutDashboard;
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex min-h-11 items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition lg:min-h-0',
                active
                  ? 'bg-gradient-to-r from-brivon-orange to-brivon-blue text-white shadow-lg shadow-brivon-blue/20'
                  : 'text-white/75 hover:bg-white/10 hover:text-white',
              )}
            >
              <Icon className="size-[18px] shrink-0" aria-hidden />
              <span className="flex-1">{item.label}</span>
              {!!item.badge && (
                <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-bold', active ? 'bg-white/25' : 'bg-brivon-orange text-white')}>
                  {item.badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {showPaymentsPromo && (
        <div className="m-3 rounded-2xl bg-[linear-gradient(135deg,#f09018,#e8590c_45%,#0078d8)] p-4">
          <CreditCard className="size-6" aria-hidden />
          <p className="mt-2 font-display text-[15px] font-bold leading-tight">Ative os pagamentos</p>
          <p className="mt-1 text-xs text-white/85">Ligue MB WAY, Multibanco e cartão para começar a vender.</p>
          <Link href={`${base}/definicoes#integracoes`} className="mt-3 inline-flex min-h-10 items-center rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-ink lg:min-h-0">
            Configurar →
          </Link>
        </div>
      )}
      <div className="flex items-center gap-2 px-5 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))] text-xs text-white/50">
        <BrivonLogo height={18} /> Lojas Brivon
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh bg-[#f4f6fb] lg:pl-64">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 lg:block">{sidebar}</aside>

      {open && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal aria-label="Menu">
          <button className="absolute inset-0 bg-ink/50 backdrop-blur-sm" aria-label="Fechar menu" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85vw]">
            {sidebar}
            <button onClick={() => setOpen(false)} className="absolute top-[calc(1.5rem+env(safe-area-inset-top))] right-2 flex size-11 items-center justify-center rounded-lg text-white/80 hover:bg-white/10" aria-label="Fechar menu">
              <X className="size-5" />
            </button>
          </aside>
        </div>
      )}

      <header className="sticky top-0 z-30 border-b border-line/70 bg-[#f4f6fb]/85 backdrop-blur-xl">
        <div className="flex h-14 items-center gap-2 px-4 sm:h-16 sm:gap-3 sm:px-6">
          {/* Em telemóvel o menu está na barra inferior; aqui fica a loja que está a ser gerida. */}
          <Link href={base} className="flex min-h-11 min-w-0 items-center gap-2.5 md:hidden">
            <span className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line bg-white">
              {store.logo
                ? <Image src={store.logo} alt="" width={32} height={32} className="size-8 object-contain p-0.5" />
                : <Store className="size-4 text-ink" aria-hidden />}
            </span>
            <span className="truncate font-display text-[15px] font-bold">{store.name}</span>
          </Link>
          <button onClick={() => setOpen(true)} className="hidden size-11 items-center justify-center rounded-lg hover:bg-white md:flex lg:hidden" aria-label="Abrir menu">
            <Menu className="size-5" />
          </button>

          <form action={`${base}/pesquisa`} className="hidden max-w-xl flex-1 items-center gap-2 rounded-xl border border-line bg-white px-3 shadow-sm md:flex">
            <Search className="size-4 text-muted" aria-hidden />
            <input name="q" placeholder="Pesquisar encomendas, produtos, clientes…" aria-label="Pesquisar"
              className="h-10 w-full bg-transparent text-sm outline-none" />
          </form>
          <div ref={menus} className="ml-auto flex shrink-0 items-center sm:gap-2">
            <Link href={`${base}/pesquisa`} className="flex size-11 items-center justify-center rounded-lg hover:bg-white md:hidden" aria-label="Pesquisar">
              <Search className="size-5" />
            </Link>
            <Link href={`/${store.slug}`} target="_blank"
              className="hidden items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-muted hover:bg-white hover:text-ink md:inline-flex">
              Ver loja <ExternalLink className="size-3.5" aria-hidden />
            </Link>

            {/* Em telemóvel as notificações abrem a toda a largura, por baixo do cabeçalho. */}
            <details key={`avisos${pathname}`} className="group sm:relative">
              <summary className="relative flex size-11 cursor-pointer list-none items-center justify-center rounded-lg hover:bg-white [&::-webkit-details-marker]:hidden" aria-label={`Notificações (${notifications.length})`}>
                <Bell className="size-5" />
                {notifications.length > 0 && (
                  <span className="absolute top-1.5 right-1.5 flex size-4 items-center justify-center rounded-full bg-brivon-orange text-[10px] font-bold text-white">
                    {notifications.length}
                  </span>
                )}
              </summary>
              <div className="absolute inset-x-3 top-full z-50 mt-2 max-h-[70dvh] overflow-y-auto overscroll-contain rounded-2xl border border-line bg-white p-2 shadow-xl sm:right-0 sm:left-auto sm:w-80">
                <p className="px-3 pt-2 pb-1 font-display text-sm font-semibold">Notificações</p>
                {notifications.length === 0 && <p className="px-3 py-4 text-sm text-muted">Está tudo em dia.</p>}
                {notifications.map((n, i) => (
                  <Link key={i} href={n.href} className="flex min-h-11 gap-3 rounded-xl px-3 py-2.5 hover:bg-canvas">
                    <span className={cn('mt-0.5 size-2.5 shrink-0 rounded-full', TONES[n.tone].split(' ')[0])} />
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold">{n.title}</span>
                      <span className="block truncate text-xs text-muted">{n.detail}</span>
                    </span>
                  </Link>
                ))}
              </div>
            </details>

            <details key={`conta${pathname}`} className="group relative">
              <summary aria-label="A minha conta" className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl py-1.5 pl-1.5 hover:bg-white sm:pr-2 [&::-webkit-details-marker]:hidden">
                <span className="flex size-8 items-center justify-center rounded-full bg-gradient-to-br from-brivon-orange to-brivon-blue text-sm font-bold text-white">
                  {user.email[0]?.toUpperCase()}
                </span>
                <span className="hidden text-left md:block">
                  <span className="block max-w-[180px] truncate text-sm font-semibold leading-tight">{user.email}</span>
                  <span className="block text-xs text-muted">{user.role}</span>
                </span>
                <ChevronDown className="size-4 text-muted max-sm:hidden" aria-hidden />
              </summary>
              <div className="absolute right-0 z-50 mt-2 w-64 max-w-[calc(100vw-2rem)] rounded-2xl border border-line bg-white p-2 shadow-xl md:w-56">
                <p className="truncate border-b border-elevated px-3 pt-1 pb-2.5 text-xs text-muted md:hidden">{user.email}<br />{user.role}</p>
                <Link href={`/${store.slug}`} target="_blank" className="block rounded-lg px-3 py-3 text-sm hover:bg-canvas md:hidden">Ver loja</Link>
                <Link href="/painel" className="block rounded-lg px-3 py-3 text-sm hover:bg-canvas md:py-2">Trocar de loja</Link>
                <Link href={`${base}/definicoes`} className="block rounded-lg px-3 py-3 text-sm hover:bg-canvas md:py-2">Definições da loja</Link>
                <form action={signOut} data-support-allowed>
                  <button className="flex w-full items-center gap-2 rounded-lg px-3 py-3 text-left text-sm text-red-700 md:py-2 hover:bg-red-50">
                    <LogOut className="size-4" aria-hidden /> Sair
                  </button>
                </form>
              </div>
            </details>
          </div>
        </div>
        {store.status !== 'active' && (
          <div className="flex flex-wrap items-center gap-3 bg-amber-soft px-4 py-1.5 text-xs sm:px-6 font-medium text-amber">
            <p>{store.status === 'draft' ? 'A loja está em rascunho: ainda não é visível ao público.' : 'A loja está suspensa pela plataforma.'}</p>
            {store.status === 'draft' && publish && (
              <form action={publish}>
                <button type="submit" className="min-h-10 rounded-md bg-amber px-3 py-1 font-semibold md:min-h-0 md:px-2.5 text-white hover:brightness-110">Publicar loja</button>
              </form>
            )}
          </div>
        )}
      </header>

      <main className="px-4 py-5 sm:px-6 sm:py-6 lg:py-8">{children}</main>

      <nav aria-label="Atalhos" data-bottom-bar="fixed"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden">
        <ul className="mx-auto flex max-w-lg">
          {tabs.map((t) => {
            const Icon = ICONS[t.icon] ?? LayoutDashboard;
            const active = isActive(t.href);
            return (
              <li key={t.href} className="min-w-0 flex-1">
                <Link href={t.href} aria-current={active ? 'page' : undefined}
                  className={cn('flex h-16 flex-col items-center justify-center gap-1 text-[clamp(0.625rem,2.9vw,0.6875rem)] font-semibold tracking-tight', active ? 'text-brivon-blue' : 'text-muted')}>
                  <span className="relative">
                    <Icon className="size-[22px]" aria-hidden />
                    {!!t.badge && (
                      <span className="absolute -top-1.5 left-3 min-w-4 rounded-full bg-brivon-orange px-1 text-center text-[10px] leading-4 font-bold text-white">{t.badge > 99 ? '99+' : t.badge}</span>
                    )}
                  </span>
                  <span className="max-w-full truncate">{t.icon === 'dashboard' ? 'Início' : t.label}</span>
                </Link>
              </li>
            );
          })}
          <li className="min-w-0 flex-1">
            <button type="button" onClick={() => setOpen(true)} aria-expanded={open}
              className={cn('flex h-16 w-full flex-col items-center justify-center gap-1 text-[clamp(0.625rem,2.9vw,0.6875rem)] font-semibold tracking-tight', inTabs ? 'text-muted' : 'text-brivon-blue')}>
              <Menu className="size-[22px]" aria-hidden /> Menu
            </button>
          </li>
        </ul>
      </nav>
    </div>
  );
}
