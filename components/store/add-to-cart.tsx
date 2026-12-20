'use client';

import { Bell, Check, Minus, Plus, ShoppingBag } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { addToCart, subscribeStockAlert } from '@/app/[store]/actions';
import { track } from '@/components/store/consent';
import { cn } from '@/lib/utils';

type Variant = { id: string; label: string; price: string; priceCents: number; compareAt: string | null; discount: number; available: number };

// Preço, escolha da variante e quantidade. O preço acompanha a variante escolhida.
export function AddToCart({ slug, base, variants, optionName }: {
  slug: string; base: string; variants: Variant[];
  /** Nome das opções, ex.: "Tamanho" ou "Peso · Formato". */
  optionName: string;
}) {
  const router = useRouter();
  const firstAvailable = variants.find((v) => v.available > 0) ?? variants[0];
  const [selected, setSelected] = useState(firstAvailable?.id);
  const [qty, setQty] = useState(1);
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const variant = variants.find((v) => v.id === selected);
  const max = Math.min(variant?.available ?? 0, 99);
  const soldOut = !variant || variant.available === 0;

  // Telemóvel: com o botão principal fora do ecrã, o preço e a compra ficam numa barra ao fundo.
  const buy = useRef<HTMLDivElement>(null);
  const [docked, setDocked] = useState(false);
  useEffect(() => {
    if (!buy.current) return;
    const io = new IntersectionObserver(([e]) => setDocked(!e.isIntersecting));
    io.observe(buy.current);
    return () => io.disconnect();
  }, []);

  function add() {
    if (!variant) return;
    setMessage(null);
    start(async () => {
      const r = await addToCart(slug, variant.id, qty);
      setMessage(r.ok ? { ok: true, text: qty > 1 ? `${qty} unidades adicionadas ao cesto` : 'Adicionado ao cesto' } : { ok: false, text: r.error });
      if (r.ok) {
        track('add_to_cart', { value: (variant.priceCents * qty) / 100, items: [{ item_id: variant.id, quantity: qty }] });
        router.refresh();
      }
    });
  }

  return (
    <div className="flex flex-col gap-5">
      {variant && (
        <div className="sm:rounded-card sm:border sm:border-line sm:bg-surface sm:p-4">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="tnum font-display text-[1.75rem] leading-tight font-bold sm:text-4xl">{variant.price}</span>
            {variant.compareAt && <span className="tnum text-base text-muted line-through" title="Preço mais baixo dos 30 dias anteriores à promoção">{variant.compareAt}</span>}
            {variant.discount > 0 && <span className="rounded-full bg-emerald px-2 py-0.5 text-xs font-bold text-white">−{variant.discount}%</span>}
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
            IVA incluído
            <span className={cn('inline-flex items-center gap-1.5 font-semibold',
              soldOut ? 'text-muted' : variant.available <= 3 ? 'text-amber' : 'text-emerald')}>
              <span className="size-2 rounded-full bg-current" aria-hidden />
              {soldOut ? 'Esgotado' : variant.available <= 3 ? `Só ${variant.available === 1 ? 'resta 1' : `restam ${variant.available}`}` : 'Em stock'}
            </span>
          </p>
          {variant.compareAt && <p className="mt-1 text-xs text-muted">Preço anterior: {variant.compareAt}, o mais baixo dos 30 dias antes da promoção.</p>}
        </div>
      )}

      {variants.length > 1 && (
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">{optionName}: <span className="font-normal text-muted">{variant?.label}</span></legend>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {variants.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => { setSelected(v.id); setQty(1); setMessage(null); }}
                aria-pressed={selected === v.id}
                aria-label={`${v.label}${v.available === 0 ? ' (esgotado)' : ''}`}
                className={cn(
                  'min-h-11 rounded-lg border px-2 py-2.5 text-center text-sm font-medium transition',
                  v.available === 0 && 'border-dashed text-muted line-through',
                  selected === v.id ? 'border-ink bg-ink text-white' : 'border-line-strong bg-surface hover:border-ink',
                )}
              >
                {v.label}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      {soldOut && variant && <StockAlert key={variant.id} slug={slug} variantId={variant.id} />}

      <div ref={buy} className={cn('flex gap-2.5 sm:gap-3', soldOut && 'hidden')}>
        <div className="flex h-12 items-center rounded-lg border border-line-strong bg-surface">
          <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} disabled={qty <= 1 || soldOut} aria-label="Menos"
            className="flex h-full w-11 items-center justify-center disabled:opacity-40"><Minus className="size-4" /></button>
          <span className="tnum w-8 text-center font-semibold" aria-live="polite">{qty}</span>
          <button type="button" onClick={() => setQty((q) => Math.min(max, q + 1))} disabled={qty >= max} aria-label="Mais"
            className="flex h-full w-11 items-center justify-center disabled:opacity-40"><Plus className="size-4" /></button>
        </div>
        <button
          type="button"
          onClick={add}
          disabled={pending || soldOut}
          className="flex h-12 flex-1 items-center justify-center gap-2 rounded-lg bg-ink text-sm font-semibold text-white transition hover:opacity-90 active:scale-[0.99] disabled:opacity-60"
        >
          <ShoppingBag className="size-5 max-xs:hidden" aria-hidden />
          {soldOut ? 'Esgotado' : pending ? 'A adicionar…' : 'Adicionar ao cesto'}
        </button>
      </div>

      {message && (
        <p role={message.ok ? 'status' : 'alert'}
          className={cn('flex items-center justify-between gap-3 rounded-lg px-4 py-3 text-sm', message.ok ? 'bg-emerald-soft text-emerald' : 'bg-red-50 text-red-700')}>
          <span className="flex items-center gap-2">{message.ok && <Check className="size-4" aria-hidden />}{message.text}</span>
          {message.ok && <Link href={`${base}/carrinho`} className="-my-2 shrink-0 py-2.5 font-semibold underline">Ver cesto →</Link>}
        </p>
      )}

      {variant && !soldOut && (
        <div data-bottom-bar="fixed" inert={!docked}
          className={cn('fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl transition duration-200 md:hidden',
            !docked && 'invisible translate-y-full')}>
          <div className="flex h-[4.5rem] items-center gap-3 px-4">
            <div className="min-w-0 flex-1">
              {message ? (
                <p className={cn('line-clamp-2 text-sm font-semibold', message.ok ? 'text-emerald' : 'text-red-700')}>{message.text}</p>
              ) : (
                <>
                  <p className="flex items-baseline gap-2">
                    <span className="tnum font-display text-lg font-bold">{variant.price}</span>
                    {variant.compareAt && <span className="tnum text-xs text-muted line-through">{variant.compareAt}</span>}
                  </p>
                  {variants.length > 1 && <p className="truncate text-xs text-muted">{variant.label}</p>}
                </>
              )}
            </div>
            {message?.ok ? (
              <Link href={`${base}/carrinho`} className="flex h-12 shrink-0 items-center rounded-lg bg-ink px-6 text-sm font-semibold text-white">Ver cesto</Link>
            ) : (
              <button type="button" onClick={add} disabled={pending}
                className="flex h-12 shrink-0 items-center gap-2 rounded-lg bg-ink px-5 text-sm font-semibold text-white disabled:opacity-60">
                <ShoppingBag className="size-5" aria-hidden /> {pending ? 'A adicionar…' : 'Adicionar'}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Esgotado: o cliente deixa o e-mail e recebe um aviso quando a variante voltar a ter stock. */
function StockAlert({ slug, variantId }: { slug: string; variantId: string }) {
  const [email, setEmail] = useState('');
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const r = await subscribeStockAlert(slug, variantId, email);
      setResult(r.ok ? { ok: true, text: 'Combinado! Enviamos um e-mail assim que voltar a haver stock.' } : { ok: false, text: r.error });
    });
  }

  if (result?.ok) {
    return <p role="status" className="flex items-center gap-2 rounded-lg bg-emerald-soft px-4 py-3 text-sm text-emerald"><Check className="size-4" aria-hidden />{result.text}</p>;
  }
  return (
    <form onSubmit={submit} className="rounded-card border border-line bg-surface p-4">
      <p className="flex items-center gap-2 text-sm font-semibold"><Bell className="size-4" aria-hidden /> Avise-me quando voltar a haver stock</p>
      <div className="mt-3 flex gap-2 max-xs:flex-col">
        <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="o-seu@email.pt" aria-label="E-mail"
          autoComplete="email" className="h-12 min-w-0 rounded-lg xs:flex-1 border border-line-strong bg-surface px-3 text-sm focus:border-ink focus:outline-none" />
        <button disabled={pending} className="h-12 shrink-0 rounded-lg bg-ink px-5 text-sm font-semibold text-white disabled:opacity-60">
          {pending ? 'A guardar…' : 'Avisar-me'}
        </button>
      </div>
      {result && !result.ok && <p role="alert" className="mt-2 text-sm text-red-700">{result.text}</p>}
      <p className="mt-2 text-xs text-muted">Usamos o e-mail só para este aviso. Pode cancelar no link do e-mail.</p>
    </form>
  );
}
