import { SlidersHorizontal } from 'lucide-react';
import Link from 'next/link';
import { CloseSheet } from '@/components/store/close-sheet';
import type { Facets, Filters } from '@/lib/stores';

const euros = (cents: number | null) => (cents == null ? '' : (cents / 100).toFixed(2).replace('.', ',').replace(/,00$/, ''));

/**
 * Filtros da montra: opções das variantes (tamanho, cor…), preço e só com stock.
 * Em telemóvel abre como folha a partir do fundo do ecrã; tocar fora (o fundo é o próprio summary) fecha.
 * Formulário GET simples (funciona sem JavaScript); mantém a pesquisa, a categoria e a ordem.
 */
export function ProductFilters({ facets, filters, action, keep }: {
  facets: Facets; filters: Filters; action: string; keep: Record<string, string | undefined>;
}) {
  const count = Object.values(filters.options).flat().length + (filters.min != null || filters.max != null ? 1 : 0) + (filters.stock ? 1 : 0);
  const clear = `${action.replace(/#.*$/, '')}?${new URLSearchParams(Object.entries(keep).filter((e): e is [string, string] => Boolean(e[1])))}#produtos`;
  return (
    <details className="sheet group relative border-line max-md:order-first max-md:flex-1 max-md:border-r md:shrink-0" open={false}>
      <summary className="flex cursor-pointer list-none items-center gap-2 px-4 text-sm font-medium max-md:h-12 max-md:text-[15px] md:rounded-full md:border md:border-line md:bg-surface md:hover:border-line-strong max-md:group-open:before:fixed max-md:group-open:before:inset-0 max-md:group-open:before:z-[45] max-md:group-open:before:bg-ink/50 md:h-10 [&::-webkit-details-marker]:hidden">
        <SlidersHorizontal className="size-4" aria-hidden /> Filtros
        {count > 0 && <span className="rounded-full bg-ink px-1.5 text-[11px] font-bold text-white">{count}</span>}
      </summary>
      <form action={action} className="z-50 space-y-5 overflow-y-auto overscroll-contain border border-line bg-surface p-5 shadow-lift max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:max-h-[85dvh] max-md:rounded-t-2xl max-md:pb-0 md:absolute md:right-0 md:mt-2 md:max-h-[70dvh] md:w-[340px] md:rounded-card">
        <div className="flex items-center justify-between md:hidden">
          <p className="font-display text-lg font-bold">Filtros</p>
          <CloseSheet />
        </div>
        {Object.entries(keep).map(([k, v]) => v && <input key={k} type="hidden" name={k} value={v} />)}
        {facets.options.map(({ key, values }) => (
          <fieldset key={key}>
            <legend className="mb-2 text-sm font-semibold">{key}</legend>
            <div className="flex flex-wrap gap-2">
              {values.map((v) => (
                <label key={v} className="cursor-pointer">
                  <input type="checkbox" name="o" value={`${key}:${v}`} defaultChecked={filters.options[key]?.includes(v)} className="peer sr-only" />
                  <span className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-line-strong px-4 text-sm md:min-h-0 md:min-w-0 md:px-3 md:py-1.5 peer-checked:border-ink peer-checked:bg-ink peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-ink">
                    {v}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        ))}
        {facets.maxPrice > facets.minPrice && (
          <fieldset>
            <legend className="mb-2 text-sm font-semibold">Preço (€)</legend>
            <div className="flex items-center gap-2">
              <input name="min" inputMode="decimal" placeholder={euros(facets.minPrice)} defaultValue={euros(filters.min)} aria-label="Preço mínimo"
                className="h-11 w-full rounded-lg md:h-10 border border-line-strong bg-surface px-3 text-sm" />
              <span className="text-muted">–</span>
              <input name="max" inputMode="decimal" placeholder={euros(facets.maxPrice)} defaultValue={euros(filters.max)} aria-label="Preço máximo"
                className="h-11 w-full rounded-lg md:h-10 border border-line-strong bg-surface px-3 text-sm" />
            </div>
          </fieldset>
        )}
        <label className="flex min-h-11 items-center gap-2 text-sm md:min-h-0">
          <input type="checkbox" name="stock" value="1" defaultChecked={filters.stock} className="size-4 accent-ink" /> Só artigos disponíveis
        </label>
        <div className="flex items-center justify-between gap-3 border-t border-line pt-4 max-md:sticky max-md:bottom-0 max-md:-mx-5 max-md:bg-surface max-md:px-5 max-md:pt-3 max-md:pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <Link href={clear} className="px-2 py-3 text-sm text-muted hover:text-ink md:p-0">Limpar</Link>
          <button className="rounded-lg bg-ink px-5 py-3 text-sm max-md:flex-1 md:py-2.5 font-semibold text-white">Ver resultados</button>
        </div>
      </form>
    </details>
  );
}
