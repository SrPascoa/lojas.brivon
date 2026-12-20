'use client';

import { Heart } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toggleWishlist } from '@/app/[store]/conta/actions';
import { cn } from '@/lib/utils';

/** Guardar/retirar da lista de desejos. Sem conta, leva a "Entrar" e volta ao produto. */
export function WishlistButton({ slug, productId, saved: initial, compact }: { slug: string; productId: string; saved: boolean; compact?: boolean }) {
  const router = useRouter();
  const [saved, setSaved] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function toggle() {
    setError(null);
    setSaved(!saved); // otimista
    start(async () => {
      const r = await toggleWishlist(slug, productId);
      if (r.login) {
        setSaved(initial);
        router.push(`${r.login}?next=${encodeURIComponent(window.location.pathname)}`);
      } else if (r.error) {
        setSaved(saved);
        setError(r.error);
      } else {
        setSaved(Boolean(r.saved));
        router.refresh();
      }
    });
  }

  const label = saved ? 'Retirar da lista de desejos' : 'Guardar na lista de desejos';
  return (
    <div>
      <button type="button" onClick={toggle} disabled={pending} aria-pressed={saved} aria-label={compact ? label : undefined}
        className={cn('inline-flex items-center justify-center gap-2 rounded-lg border text-sm font-semibold transition disabled:opacity-70',
          compact ? 'size-10 border-line max-sm:rounded-full max-sm:border-0 max-sm:shadow-sm bg-surface/90 backdrop-blur hover:bg-surface' : 'h-12 w-full border-line-strong bg-surface px-5 hover:bg-elevated',
          saved && 'text-red-600')}>
        <Heart className={cn('size-5', saved && 'fill-current')} aria-hidden />
        {!compact && (saved ? 'Na lista de desejos' : 'Guardar na lista de desejos')}
      </button>
      {error && <p role="alert" className="mt-1 text-xs text-red-700">{error}</p>}
    </div>
  );
}
