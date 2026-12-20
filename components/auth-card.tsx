import Link from 'next/link';
import { AuthShowcase } from '@/components/auth-showcase';
import { BrivonLogo } from '@/components/brivon-logo';
import { BoxReveal } from '@/components/ui/modern-animated-sign-in';
import { isSupabaseConfigured } from '@/lib/supabase';

// Moldura das páginas de autenticação: animação à esquerda (desktop), formulário à direita.
export function AuthCard({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh">
      <section className="hidden w-1/2 border-r border-line bg-surface lg:block">
        <AuthShowcase />
      </section>

      <section className="flex w-full flex-col items-center justify-center px-5 py-8 sm:px-[8%] sm:py-12 lg:w-1/2">
        <div className="flex w-full max-w-sm flex-col gap-4">
          <Link href="/" className="mb-2 sm:mb-4 lg:hidden" aria-label="Lojas Brivon — início">
            <BrivonLogo height={40} withText priority />
          </Link>
          <BoxReveal duration={0.3}>
            <h1 className="text-[clamp(1.5rem,7.5vw,1.875rem)] font-bold text-ink">{title}</h1>
          </BoxReveal>
          {subtitle && (
            <BoxReveal duration={0.3} className="pb-2">
              <p className="max-w-sm text-sm text-muted">{subtitle}</p>
            </BoxReveal>
          )}
          {isSupabaseConfigured ? children : (
            <p className="rounded-lg bg-elevated px-3 py-2 text-sm text-muted">
              O login precisa da base de dados. Defina as variáveis do Supabase (ver README) para o ativar.
            </p>
          )}
          <Link href="/" className="mt-3 py-3 text-center text-xs text-muted hover:text-ink">← Voltar às lojas</Link>
        </div>
      </section>
    </main>
  );
}
