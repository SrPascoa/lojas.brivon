import Link from 'next/link';
import { BrivonLogo } from '@/components/brivon-logo';
import { isPlatformAdmin, requireUser } from '@/lib/auth';
import { signOut } from '../../entrar/actions';

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const admin = await isPlatformAdmin();

  return (
    <div className="min-h-dvh">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-14 max-w-[1100px] items-center justify-between gap-2 px-4 sm:h-16 sm:gap-4">
          <nav className="scroll-row flex min-w-0 items-center text-sm font-semibold whitespace-nowrap sm:gap-1">
            <Link href="/painel" aria-label="Painel" className="mr-1 flex h-11 shrink-0 items-center gap-2 font-display text-lg font-bold sm:mr-3">
              <BrivonLogo height={30} />
              <span className="max-sm:hidden">Painel</span>
            </Link>
            <Link href="/painel" className="rounded-lg px-2.5 py-3 text-muted hover:bg-elevated hover:text-ink sm:px-3 md:py-1.5">As minhas lojas</Link>
            {admin && (
              <Link href="/developer" className="rounded-lg px-2.5 py-3 text-muted hover:bg-elevated hover:text-ink sm:px-3 md:py-1.5">Developer Console</Link>
            )}
          </nav>
          <form action={signOut} className="flex shrink-0 items-center gap-3">
            <span className="hidden text-sm text-muted sm:inline">{user.email}</span>
            <button type="submit" className="rounded-lg px-2.5 py-3 text-sm font-semibold hover:bg-elevated sm:px-3 md:py-1.5">Sair</button>
          </form>
        </div>
      </header>
      <main className="mx-auto max-w-[1100px] px-4 py-6 sm:py-8">{children}</main>
    </div>
  );
}
