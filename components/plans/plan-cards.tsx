import { Check, Minus } from 'lucide-react';
import { formatPrice } from '@/lib/format';
import { FEATURES, RECOMMENDED_PLAN, type Feature, type Plan } from '@/lib/plans';
import { cn } from '@/lib/utils';

// Cartões dos planos: página pública /planos e página "Plano e faturação" do painel.
// `cta` desenha o botão de cada plano (link para registo, ou formulário de subscrição).

const limit = (n: number | null, unit: string) => (n == null ? `${unit} ilimitados` : `Até ${n.toLocaleString('pt-PT')} ${unit}`);

const INCLUDED_IN_ALL = [
  'Loja online com o seu link e o seu design',
  'Cartão, Apple Pay, Google Pay, MB WAY e Multibanco',
  'Cupões, promoções e avaliações',
  'Envios e IVA para Portugal, Ilhas, UE e mundo',
];

export function PlanCards({ plans, current, cta }: {
  plans: Plan[];
  current?: string | null;
  cta: (plan: Plan) => React.ReactNode;
}) {
  return (
    <div className="grid gap-5 lg:grid-cols-3">
      {plans.map((p) => {
        const featured = p.code === RECOMMENDED_PLAN;
        const isCurrent = p.code === current;
        return (
          <article key={p.code} className={cn(
            'relative flex flex-col rounded-2xl border bg-surface p-5 sm:p-6',
            isCurrent ? 'border-brivon-blue ring-2 ring-brivon-blue/30' : featured ? 'border-brivon-orange shadow-lift' : 'border-line',
          )}>
            {(isCurrent || featured) && (
              <span className={cn('absolute -top-3 left-6 rounded-full px-3 py-1 text-xs font-bold text-white',
                isCurrent ? 'bg-brivon-blue' : 'bg-gradient-to-r from-brivon-orange to-brivon-blue')}>
                {isCurrent ? 'Plano atual' : 'Mais escolhido'}
              </span>
            )}
            <h3 className="font-display text-xl font-bold">{p.name}</h3>
            {p.tagline && <p className="mt-1 text-sm text-muted">{p.tagline}</p>}
            <p className="mt-5 flex items-baseline gap-1">
              <span className="tnum font-display text-4xl font-bold">{formatPrice(p.monthly_cents).replace(/,00(?=\s?€)/, '')}</span>
              <span className="text-sm text-muted">/mês + IVA</span>
            </p>
            <p className="text-xs text-muted">Sem comissões sobre as vendas</p>

            <div className="mt-5">{cta(p)}</div>

            <ul className="mt-6 space-y-2.5 text-sm">
              <li className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-emerald" aria-hidden />{limit(p.max_products, 'produtos')}</li>
              <li className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-emerald" aria-hidden />{limit(p.max_members, 'membros de equipa')}</li>
              {(Object.keys(FEATURES) as Feature[]).map((f) => {
                const has = p.features.includes(f);
                return (
                  <li key={f} className={cn('flex gap-2', !has && 'text-muted/70')}>
                    {has
                      ? <Check className="mt-0.5 size-4 shrink-0 text-emerald" aria-hidden />
                      : <Minus className="mt-0.5 size-4 shrink-0" aria-hidden />}
                    <span>{FEATURES[f].label}<span className="sr-only">{has ? ': incluído' : ': não incluído'}</span></span>
                  </li>
                );
              })}
            </ul>
          </article>
        );
      })}
    </div>
  );
}

export function IncludedInAll() {
  return (
    <div className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
      <p className="font-display text-lg font-semibold">Incluído em todos os planos</p>
      <ul className="mt-4 grid gap-2.5 text-sm sm:grid-cols-2">
        {INCLUDED_IN_ALL.map((t) => (
          <li key={t} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-emerald" aria-hidden />{t}</li>
        ))}
      </ul>
    </div>
  );
}
