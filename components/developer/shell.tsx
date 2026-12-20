'use client';

import {
  ArrowLeft, BadgeCheck, BugOff, Building2, Gauge, Headset, Landmark, Layers, LogOut, Megaphone, Menu, Receipt, ServerCog, Users, X, type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { BrivonLogo } from '@/components/brivon-logo';
import { cn } from '@/lib/utils';

// Moldura da Developer Console: menu por grupos (como na consola da app Brivon), sem ligação a nenhuma loja.

type Item = { href: string; label: string; icon: LucideIcon; badge?: 'transfers' | 'errors' | 'invoices' };
const GROUPS: { title: string; items: Item[] }[] = [
  { title: 'Plataforma', items: [
    { href: '/developer', label: 'Dashboard', icon: Gauge },
    { href: '/developer/empresas', label: 'Empresas', icon: Building2 },
    { href: '/developer/utilizadores', label: 'Utilizadores', icon: Users },
  ] },
  { title: 'Negócio', items: [
    { href: '/developer/subscricoes', label: 'Planos contratados', icon: BadgeCheck },
    { href: '/developer/transferencias', label: 'Transferências', icon: Landmark, badge: 'transfers' },
    { href: '/developer/faturacao', label: 'Faturação', icon: Receipt, badge: 'invoices' },
    { href: '/developer/planos', label: 'Planos e preços', icon: Layers },
  ] },
  { title: 'Comunicação', items: [
    { href: '/developer/avisos', label: 'Avisos às empresas', icon: Megaphone },
    { href: '/developer/suporte', label: 'Acessos de suporte', icon: Headset },
  ] },
  { title: 'Sistema', items: [
    { href: '/developer/erros', label: 'Erros', icon: BugOff, badge: 'errors' },
    { href: '/developer/sistema', label: 'Estado do sistema', icon: ServerCog },
  ] },
];
const ITEMS = GROUPS.flatMap((g) => g.items);

export function ConsoleShell({ email, badges, signOut, children }: {
  email: string;
  badges: Record<NonNullable<Item['badge']>, number>;
  signOut: () => Promise<void>;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = ''; document.removeEventListener('keydown', onKey); };
  }, [open]);

  const isActive = (href: string) => (href === '/developer' ? pathname === href : pathname.startsWith(href));
  const current = ITEMS.find((i) => isActive(i.href));
  const footerLink = 'flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-medium text-white/75 transition hover:bg-white/10 hover:text-white lg:min-h-0';

  const sidebar = (
    <div className="flex h-full flex-col bg-[linear-gradient(180deg,#0b1224_0%,#111b3a_55%,#1a1442_100%)] text-white">
      <Link href="/developer" className="flex items-center gap-3 pt-[calc(1.25rem+env(safe-area-inset-top))] pr-14 pb-4 pl-5">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-white"><BrivonLogo height={30} /></span>
        <span className="min-w-0">
          <span className="block font-display text-base font-bold">Lojas Brivon</span>
          <span className="block text-xs text-white/60">Developer Console</span>
        </span>
      </Link>
      <nav aria-label="Developer Console" className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-3 pb-4">
        {GROUPS.map((g) => (
          <div key={g.title}>
            <p className="px-3 pb-1 text-xs font-semibold text-white/50">{g.title}</p>
            {g.items.map(({ href, label, icon: Icon, badge }) => {
              const active = isActive(href);
              const count = badge ? badges[badge] : 0;
              return (
                <Link key={href} href={href} aria-current={active ? 'page' : undefined} className={cn(
                  'flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition lg:min-h-0',
                  active ? 'bg-gradient-to-r from-brivon-orange to-brivon-blue text-white shadow-lg shadow-brivon-blue/20' : 'text-white/75 hover:bg-white/10 hover:text-white',
                )}>
                  <Icon className="size-[18px] shrink-0" aria-hidden />
                  <span className="flex-1">{label}</span>
                  {count > 0 && <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-bold', active ? 'bg-white/25' : 'bg-brivon-orange text-white')}>{count > 99 ? '99+' : count}</span>}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
      <div className="border-t border-white/10 px-3 pt-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <p className="truncate px-3 py-1.5 text-xs text-white/60">{email}</p>
        <Link href="/painel" className={footerLink}><ArrowLeft className="size-[18px]" aria-hidden /> As minhas lojas</Link>
        <form action={signOut}><button className={footerLink}><LogOut className="size-[18px]" aria-hidden /> Sair</button></form>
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
            <button onClick={() => setOpen(false)} className="absolute top-[calc(1.25rem+env(safe-area-inset-top))] right-2 flex size-11 items-center justify-center rounded-lg text-white/80 hover:bg-white/10" aria-label="Fechar menu">
              <X className="size-5" />
            </button>
          </aside>
        </div>
      )}
      <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-line/70 bg-[#f4f6fb]/85 px-2 backdrop-blur-xl lg:hidden">
        <button onClick={() => setOpen(true)} className="flex size-11 items-center justify-center rounded-lg hover:bg-white" aria-label="Abrir menu" aria-expanded={open}>
          <Menu className="size-5" />
        </button>
        <span className="truncate font-display text-[15px] font-bold">{current?.label ?? 'Developer Console'}</span>
      </header>
      <main className="mx-auto max-w-[1280px] px-4 py-5 sm:px-6 sm:py-6 lg:py-8">{children}</main>
    </div>
  );
}
