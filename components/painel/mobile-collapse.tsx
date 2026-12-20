'use client';

import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/lib/utils';

/** Em telemóvel esconde um bloco comprido atrás de um botão; em ecrãs maiores está sempre aberto. */
export function MobileCollapse({ label, children }: { label: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
        className="flex min-h-11 w-full items-center justify-between gap-3 text-sm font-semibold text-brivon-blue md:hidden">
        {label} <ChevronDown className={cn('size-5 transition', open && 'rotate-180')} aria-hidden />
      </button>
      <div className={cn('md:mt-0 md:block', open ? 'mt-3' : 'hidden')}>{children}</div>
    </>
  );
}
