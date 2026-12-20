'use client';

import { Plus } from 'lucide-react';
import { useId, useState } from 'react';
import { cn } from '@/lib/utils';

/** Coluna do rodapé: em telemóvel abre e fecha; em ecrãs maiores está sempre aberta. */
export function FooterGroup({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="text-sm max-sm:border-b max-sm:border-white/15">
      <p className="font-semibold text-white max-sm:hidden">{title}</p>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={id}
        className="flex min-h-13 w-full items-center justify-between font-semibold text-white sm:hidden">
        {title} <Plus className={cn('size-5 transition', open && 'rotate-45')} strokeWidth={1.75} aria-hidden />
      </button>
      <ul id={id} className={cn('grid sm:mt-4 sm:gap-2 max-sm:pb-3 max-sm:[&_:is(a,button)]:block max-sm:[&_:is(a,button)]:w-full max-sm:[&_:is(a,button)]:py-2.5 max-sm:[&_:is(a,button)]:text-left', !open && 'max-sm:hidden')}>
        {children}
      </ul>
    </div>
  );
}
