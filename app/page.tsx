import Image from 'next/image';
import Link from 'next/link';
import { BrivonLogo } from '@/components/brivon-logo';
import { HeroTitle } from '@/components/hero-title';
import { listStores } from '@/lib/stores';
import { assetUrl } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

// Página da plataforma (loja.brivon.pt): lista as lojas ativas.
export default async function PlatformHome() {
  const stores = await listStores();

  return (
    <main className="mx-auto max-w-[1360px] px-4 pt-5 pb-12 sm:px-12 sm:pt-12">
      <div className="flex items-center justify-between gap-4">
        <Link href="/" aria-label="Lojas Brivon — início">
          <BrivonLogo height={44} withText priority />
        </Link>
        <nav className="flex shrink-0 items-center gap-2">
          <Link href="/planos" className="hidden rounded-lg px-3 py-2 text-sm font-semibold hover:bg-elevated sm:inline-block">Planos e preços</Link>
          <Link href="/painel" className="rounded-lg border border-line-strong bg-surface px-3 py-3 text-[13px] font-semibold whitespace-nowrap xs:text-sm sm:px-4 sm:py-2 hover:bg-elevated">
            Área de empresas
          </Link>
        </nav>
      </div>
      <div className="mt-9 max-w-4xl sm:mt-10">
        <HeroTitle />
        <p className="hero-word mt-5 max-w-xl text-muted sm:mt-6 sm:text-lg" style={{ '--i': 5 } as React.CSSProperties}>
          Lojas online de empresas portuguesas, com pagamento MB WAY, Multibanco e cartão.
        </p>
        {/* hero-word define o display: a fila de botões tem de ser um elemento de dentro. */}
        <div className="hero-word mt-7 max-sm:w-full sm:mt-8" style={{ '--i': 6 } as React.CSSProperties}>
          <div className="flex flex-wrap gap-3">
          <Link href="/criar-loja" className="rounded-lg bg-gradient-to-r from-brivon-orange to-brivon-blue px-5 py-3.5 text-center text-sm font-semibold text-white hover:brightness-110 max-sm:w-full sm:py-3">
            Criar a minha loja: 14 dias grátis
          </Link>
          <Link href="/planos" className="rounded-lg border border-line-strong bg-surface px-5 py-3.5 text-center text-sm font-semibold hover:bg-elevated max-sm:w-full sm:py-3">
            Ver planos
          </Link>
          </div>
        </div>
      </div>

      <div className="mt-10 sm:mt-14">
        {stores.length === 0 ? (
          <p className="text-muted">Ainda não há lojas publicadas.</p>
        ) : (
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
            {stores.map((s) => {
              const logo = assetUrl(s.logo_path);
              return (
                <li key={s.id}>
                  <Link
                    href={`/${s.slug}`}
                    className="flex items-center gap-4 rounded-card border border-line bg-surface p-4 transition sm:p-5 hover:-translate-y-0.5 hover:shadow-lift"
                  >
                    <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-ink font-display text-lg font-bold text-white">
                      {logo ? <Image src={logo} alt="" width={48} height={48} className="size-12 object-contain bg-white" /> : s.name[0]}
                    </span>
                    <span className="min-w-0">
                      <span className="block font-display text-lg font-semibold">{s.name}</span>
                      <span className="block text-sm text-muted">/{s.slug}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </main>
  );
}
