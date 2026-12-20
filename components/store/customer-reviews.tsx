'use client';

import { ChevronDown } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';

export function CustomerReviews({ rating, children }: { rating: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const title = 'O que dizem os clientes';

  return (
    <section aria-labelledby="titulo-avaliacoes" className="mx-auto max-w-[1360px] px-4 pt-8 sm:px-12 sm:pt-16">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h2 id="titulo-avaliacoes" className="w-full text-xl font-bold sm:w-auto sm:text-3xl">
          <span className="max-sm:hidden">{title}</span>
          <button type="button" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(value => !value)}
            className="flex min-h-12 w-full items-center justify-between gap-3 rounded-lg text-left sm:hidden">
            <span>
              {title}
              <span className="mt-1 flex items-center gap-2 text-sm font-normal text-muted">{rating}</span>
            </span>
            <ChevronDown aria-hidden className={`size-5 shrink-0 text-muted motion-safe:transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>
        </h2>
        <p className="hidden items-center gap-2 text-sm text-muted sm:flex">{rating}</p>
      </div>
      <div id={panelId} className={open ? undefined : 'max-sm:hidden'}>{children}</div>
    </section>
  );
}
