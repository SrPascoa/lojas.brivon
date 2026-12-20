import type { Metadata } from 'next';
import { ChevronDown } from 'lucide-react';
import Link from 'next/link';
import { BrivonLogo } from '@/components/brivon-logo';
import { IncludedInAll, PlanCards } from '@/components/plans/plan-cards';
import { listPlans, RECOMMENDED_PLAN, TRIAL_DAYS } from '@/lib/plans';
import { cn } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'Planos e preços · Lojas Brivon',
  description: `Crie a loja online da sua empresa. ${TRIAL_DAYS} dias grátis, sem cartão e sem comissões sobre as vendas.`,
};

export const revalidate = 3600;

const FAQ = [
  ['Preciso de cartão para experimentar?', `Não. Tem ${TRIAL_DAYS} dias com todas as funcionalidades, sem limites, antes de escolher um plano. Só indica o método de pagamento quando decidir continuar.`],
  ['O que acontece quando a experiência termina?', 'Se ainda não subscreveu, a loja deixa de aceitar encomendas, mas nada se perde: produtos, clientes e definições ficam guardados até escolher um plano.'],
  ['Como é feita a cobrança?', 'Mensalmente, por cartão ou débito direto SEPA, ou 1 ano por transferência bancária (12 meses pelo preço de 10), com fatura em nome da sua empresa (com NIF). Pode mudar de plano ou cancelar no painel a qualquer momento.'],
  ['A Brivon cobra comissão sobre as vendas?', 'Não. Paga só a mensalidade. As taxas dos meios de pagamento (Stripe, ifthenpay) são as da sua própria conta.'],
  ['Posso mudar de plano?', 'Sim. Ao subir, as novas funcionalidades ficam logo ativas e paga só a diferença proporcional. Ao descer, o crédito passa para a fatura seguinte.'],
] as const;

export default async function PricingPage() {
  const plans = await listPlans();
  return (
    <main className="mx-auto max-w-[1200px] px-4 pt-5 pb-12 sm:px-8 sm:pt-12">
      <div className="flex items-center justify-between gap-4">
        <Link href="/" aria-label="Lojas Brivon — início"><BrivonLogo height={40} withText priority /></Link>
        <Link href="/entrar" className="shrink-0 rounded-lg border border-line-strong bg-surface px-3 py-3 text-[13px] font-semibold whitespace-nowrap xs:text-sm sm:px-4 sm:py-2 hover:bg-elevated">
          Área de empresas
        </Link>
      </div>

      <header className="mx-auto mt-9 max-w-2xl text-center sm:mt-14">
        <h1 className="font-display text-[clamp(1.75rem,8.5vw,2.25rem)] leading-tight font-bold text-balance sm:text-5xl sm:leading-none">Planos para cada fase do seu negócio</h1>
        <p className="mt-4 text-muted sm:text-lg">
          Experimente {TRIAL_DAYS} dias grátis, sem cartão. Sem comissões sobre as vendas, sem fidelização.
        </p>
      </header>

      <div className="mt-10 sm:mt-12">
        <PlanCards plans={plans} cta={(p) => (
          <Link href="/criar-loja" className={cn(
            'flex h-11 w-full items-center justify-center rounded-lg text-sm font-semibold transition',
            p.code === RECOMMENDED_PLAN
              ? 'bg-gradient-to-r from-brivon-orange to-brivon-blue text-white hover:brightness-110'
              : 'border border-line-strong bg-surface hover:bg-elevated',
          )}>
            Começar {TRIAL_DAYS} dias grátis
          </Link>
        )} />
      </div>

      <div className="mt-8"><IncludedInAll /></div>

      <section className="mx-auto mt-12 max-w-3xl sm:mt-16">
        <h2 className="font-display text-2xl font-bold">Perguntas frequentes</h2>
        <div className="mt-6 divide-y divide-line rounded-2xl border border-line bg-surface">
          {FAQ.map(([q, a]) => (
            <details key={q} className="group px-4 sm:px-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-4 font-semibold group-open:text-brivon-blue [&::-webkit-details-marker]:hidden">
                {q} <ChevronDown className="size-5 shrink-0 text-muted transition group-open:rotate-180" aria-hidden />
              </summary>
              <p className="-mt-2 pb-4 text-sm text-muted">{a}</p>
            </details>
          ))}
        </div>
        <p className="mt-6 text-center text-xs text-muted">Valores mensais sem IVA (23%). Precisa de um acordo à medida? Fale connosco.</p>
      </section>
    </main>
  );
}
