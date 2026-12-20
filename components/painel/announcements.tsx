'use client';

import { X } from 'lucide-react';
import { useEffect, useState } from 'react';

// Avisos da Brivon no topo do painel da loja. Fechar vale para este browser; os críticos não se fecham.
export type Announcement = { id: string; title: string; body: string; severity: 'info' | 'warning' | 'critical' };

const TONE = {
  info: 'border-sky-200 bg-sky-50 text-sky-900',
  warning: 'border-amber-200 bg-amber-50 text-amber-900',
  critical: 'border-red-200 bg-red-50 text-red-800',
};
const KEY = 'brivon-avisos-fechados';

export function Announcements({ items }: { items: Announcement[] }) {
  // null até se saber o que já foi fechado, para um aviso fechado não aparecer por um instante.
  const [closed, setClosed] = useState<string[] | null>(null);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? '[]');
      setClosed(Array.isArray(saved) ? saved : []);
    } catch {
      setClosed([]);
    }
  }, []);
  const visible = items.filter((a) => a.severity === 'critical' || (closed && !closed.includes(a.id)));
  if (!visible.length) return null;

  function close(id: string) {
    const next = [...(closed ?? []), id].slice(-50);
    setClosed(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // Navegação privada: fecha só nesta página.
    }
  }

  return (
    <div className="mb-6 space-y-3">
      {visible.map((a) => (
        <div key={a.id} role={a.severity === 'critical' ? 'alert' : 'status'}
          className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${TONE[a.severity]}`}>
          <div className="min-w-0">
            <p className="font-semibold">{a.title}</p>
            <p className="mt-0.5 whitespace-pre-line">{a.body}</p>
          </div>
          {a.severity !== 'critical' && (
            <button type="button" onClick={() => close(a.id)} aria-label={`Fechar o aviso ${a.title}`}
              className="-my-1.5 -mr-2 flex size-11 shrink-0 items-center justify-center rounded-lg hover:bg-white/60 md:size-9">
              <X className="size-4" aria-hidden />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
