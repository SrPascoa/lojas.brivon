'use client';

import { Search } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { formatPrice } from '@/lib/format';

type Hit = { name: string; slug: string; price_cents: number | null; image: string | null };

/** Pesquisa da loja com sugestões de produtos enquanto se escreve. Sem JavaScript, é um formulário normal. */
export function SearchBox({ action, base, suggestUrl, compact }: { action: string; base: string; suggestUrl: string; compact?: boolean }) {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Hit[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const listId = useId();
  const seq = useRef(0);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setHits([]); return; }
    const id = ++seq.current;
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`${suggestUrl}?q=${encodeURIComponent(term)}`);
        if (id === seq.current) setHits(res.ok ? await res.json() : []);
      } catch { /* sem sugestões */ }
    }, 180);
    return () => clearTimeout(t);
  }, [q, suggestUrl]);

  const show = open && hits.length > 0;
  return (
    <form action={action} role="search" className="relative w-full" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <label className={`flex items-center gap-2 rounded-full border border-line bg-surface px-4 focus-within:border-ink h-11 ${compact ? 'shadow-sm' : ''}`}>
        <Search className="size-4 shrink-0 text-muted" aria-hidden />
        <input name="q" type="search" placeholder="Pesquisar na loja" aria-label="Pesquisar na loja" autoComplete="off" enterKeyHint="search"
          role="combobox" aria-expanded={show} aria-controls={listId} aria-autocomplete="list"
          aria-activedescendant={show && active >= 0 ? `${listId}-${active}` : undefined}
          value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); setActive(-1); }} onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (!show) return;
            if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(hits.length - 1, a + 1)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(-1, a - 1)); }
            else if (e.key === 'Escape') setOpen(false);
            else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); window.location.href = `${base}/produto/${hits[active].slug}`; }
          }}
          className="w-full bg-transparent text-sm outline-none placeholder:text-muted" />
      </label>
      {show && (
        <ul id={listId} role="listbox" className="absolute inset-x-0 top-full z-50 mt-2 max-h-[60dvh] overflow-y-auto overscroll-contain rounded-card border border-line bg-surface shadow-lift">
          {hits.map((h, i) => (
            <li key={h.slug} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
              <Link href={`${base}/produto/${h.slug}`} onClick={() => setOpen(false)}
                className={`flex items-center gap-3 px-3 py-2 text-sm hover:bg-elevated ${i === active ? 'bg-elevated' : ''}`}>
                <span className="size-10 shrink-0 overflow-hidden rounded-md bg-elevated">
                  {h.image && <Image src={h.image} alt="" width={40} height={40} className="size-10 object-cover" />}
                </span>
                <span className="min-w-0 flex-1 truncate font-medium">{h.name}</span>
                {h.price_cents != null && <span className="tnum shrink-0 text-muted">{formatPrice(h.price_cents)}</span>}
              </Link>
            </li>
          ))}
          <li><button className="w-full border-t border-line px-3 py-2.5 text-left text-sm font-semibold hover:bg-elevated">Ver todos os resultados para “{q.trim()}”</button></li>
        </ul>
      )}
    </form>
  );
}
