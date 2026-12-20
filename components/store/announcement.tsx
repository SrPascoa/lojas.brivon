'use client';

import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';

/**
 * Faixa de topo. Um texto com várias mensagens ("Envio grátis… | Entregas CTT 24h") mostra, em
 * telemóvel, uma de cada vez. Em ecrãs largos, ou com animações desligadas, aparece tudo.
 */
export function Announcement({ text }: { text: string }) {
  const parts = text.split(/\s*[|·•]\s*/).filter(Boolean);
  const rotate = parts.length > 1;
  const [i, setI] = useState(0);
  useEffect(() => {
    if (!rotate) return;
    const t = setInterval(() => setI((n) => n + 1), 5000);
    return () => clearInterval(t);
  }, [rotate]);
  return (
    <div className="bg-ink px-4 py-2 text-center text-xs font-medium text-balance text-white sm:tracking-wide">
      <p className={cn(rotate && 'max-sm:motion-safe:sr-only')}>{text}</p>
      {rotate && (
        // Todas na mesma célula: a altura da faixa não muda quando a mensagem roda.
        <div aria-hidden className="grid items-center motion-reduce:hidden sm:hidden">
          {parts.map((part, n) => (
            <span key={n} className={cn('transition-opacity duration-500 [grid-area:1/1]', n !== i % parts.length && 'opacity-0')}>{part}</span>
          ))}
        </div>
      )}
    </div>
  );
}
