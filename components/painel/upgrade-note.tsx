import Link from 'next/link';
import { Sparkles } from 'lucide-react';
import { FEATURES, listPlans, minPlanFor, type Feature } from '@/lib/plans';

/** "Disponível a partir do plano X" com link para a página do plano (server component). */
export async function UpgradeNote({ storeId, feature, className = '' }: { storeId: string; feature: Feature; className?: string }) {
  const plan = minPlanFor(feature, await listPlans());
  return (
    <div className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-brivon-blue/40 bg-sky-50/60 p-4 text-sm ${className}`}>
      <p className="flex items-start gap-2">
        <Sparkles className="mt-0.5 size-4 shrink-0 text-brivon-blue" aria-hidden />
        <span><strong>{FEATURES[feature].label}</strong> está disponível a partir do plano {plan?.name ?? 'Crescimento'}. {FEATURES[feature].hint}.</span>
      </p>
      <Link href={`/painel/${storeId}/plano`} className="shrink-0 rounded-lg bg-gradient-to-r from-brivon-orange to-brivon-blue px-3 py-1.5 text-xs font-semibold text-white">
        Ver planos
      </Link>
    </div>
  );
}
