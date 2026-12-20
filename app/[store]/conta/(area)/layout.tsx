import type { Metadata } from 'next';
import { LogOut } from 'lucide-react';
import { displayName, myWishlist, requireCustomer } from '@/lib/customer-auth';
import { signOut } from '../actions';
import { AccountNav } from '../nav';

export const metadata: Metadata = { title: 'A minha conta', robots: { index: false } };

// Área de cliente: menu lateral + conteúdo. Em telemóvel, a página da conta é a lista das secções
// (AccountMenu) e cada secção tem uma ligação para voltar.
export default async function AccountLayout({ children, params }: { children: React.ReactNode; params: Promise<{ store: string }> }) {
  const me = await requireCustomer((await params).store);
  const [{ data: orders }, wishlist] = await Promise.all([
    me.db.rpc('my_orders', { p_store_id: me.store.id }),
    myWishlist(me.store.id),
  ]);
  const name = displayName(me);
  const fullName = [me.customer?.first_name, me.customer?.last_name].filter(Boolean).join(' ') || name;
  const initials = fullName.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase() || '•';

  return (
    <main className="mx-auto max-w-[1240px] px-4 py-5 sm:px-12 sm:py-10">
      <div className="grid gap-2 md:gap-6 lg:grid-cols-[260px_1fr] lg:gap-10">
        <aside className="max-md:contents md:space-y-4 lg:sticky lg:top-28 lg:self-start">
          <div className="flex items-center gap-3 rounded-card border border-line bg-surface p-3 max-md:hidden sm:p-4">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-emerald text-base font-bold text-white" aria-hidden>{initials}</span>
            <div className="min-w-0">
              <p className="truncate font-semibold">{fullName}</p>
              <p className="truncate text-xs text-muted">{me.user.email}</p>
            </div>
          </div>
          <AccountNav base={me.base} counts={{ orders: ((orders ?? []) as unknown[]).length, wishlist: wishlist.length }} />
          <form action={signOut.bind(null, me.store.slug)} className="hidden lg:block">
            <button className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-muted transition hover:bg-elevated hover:text-ink">
              <LogOut className="size-4" aria-hidden /> Terminar sessão
            </button>
          </form>
        </aside>
        <div className="min-w-0">
          {!me.customer && (
            <p className="mb-6 rounded-lg bg-amber-soft px-4 py-3 text-sm text-amber">
              Não conseguimos ligar a conta a esta loja. Se o problema continuar, contacte {me.store.email ?? 'a loja'}.
            </p>
          )}
          {children}
          <form action={signOut.bind(null, me.store.slug)} className="mt-10 lg:hidden">
            <button className="flex min-h-11 items-center gap-2 text-sm font-semibold text-muted hover:text-ink"><LogOut className="size-4" aria-hidden /> Terminar sessão</button>
          </form>
        </div>
      </div>
    </main>
  );
}
