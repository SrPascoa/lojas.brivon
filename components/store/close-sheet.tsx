'use client';

import { X } from 'lucide-react';

/** Fecha o <details> que o contém (folha de filtros em telemóvel). */
export function CloseSheet() {
  return (
    <button type="button" aria-label="Fechar" onClick={(e) => e.currentTarget.closest('details')?.removeAttribute('open')}
      className="-mr-2.5 flex size-11 items-center justify-center rounded-lg hover:bg-elevated">
      <X className="size-5" aria-hidden />
    </button>
  );
}
