'use client';

import { ArrowUpDown } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';

// Ordenação da lista de produtos: muda o parâmetro ?ordem= sem perder a pesquisa nem a categoria.
export function SortSelect({ options, value }: { options: Record<string, string>; value: string }) {
  const router = useRouter();
  const params = useSearchParams();
  return (
    <label className="relative flex min-w-0 items-center gap-2 text-sm max-md:flex-1">
      <ArrowUpDown className="pointer-events-none absolute left-4 size-4 md:hidden" aria-hidden />
      <span className="text-muted max-md:sr-only">Ordenar</span>
      <select
        value={value}
        onChange={(e) => {
          const q = new URLSearchParams(params.toString());
          if (e.target.value === 'recentes') q.delete('ordem'); else q.set('ordem', e.target.value);
          // Caminho real do browser (num domínio próprio o proxy reescreve o URL interno).
          router.push(`${window.location.pathname}${q.size ? `?${q}` : ''}#produtos`, { scroll: false });
        }}
        className="font-medium max-md:h-12 max-md:w-full max-md:truncate max-md:mr-3 max-md:bg-transparent max-md:pl-10 md:h-10 md:rounded-full md:border md:border-line md:bg-surface md:px-3 md:focus:border-ink md:focus:outline-none"
      >
        {Object.entries(options).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
      </select>
    </label>
  );
}
