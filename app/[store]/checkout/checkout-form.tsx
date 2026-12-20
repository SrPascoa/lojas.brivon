'use client';

import { ChevronDown, Gift, Lock, Tag } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { COUNTRIES } from '@/lib/countries';
import { formatPrice } from '@/lib/format';
import type { MethodOption } from '@/lib/integrations';
import { cn } from '@/lib/utils';
import { getQuote, placeOrder, saveCartEmail, type Cart, type Quote } from '../actions';


const input = 'h-11 w-full rounded-lg border border-line-strong bg-canvas px-3 text-[15px] focus:border-ink focus:outline-none focus:ring-[3px] focus:ring-line';

function Text({ label, name, value, onChange, required, type = 'text', autoComplete, placeholder, inputMode, className }: {
  label: string; name: string; value: string; onChange: (v: string) => void; required?: boolean; type?: string;
  autoComplete?: string; placeholder?: string; inputMode?: 'numeric' | 'tel' | 'email'; className?: string;
}) {
  return (
    <label className={cn('flex flex-col gap-1.5', className)}>
      <span className="text-[13px] font-medium text-slate-700">{label}{required && <span className="text-red-600"> *</span>}</span>
      <input name={name} type={type} value={value} onChange={(e) => onChange(e.target.value)} required={required}
        autoComplete={autoComplete} placeholder={placeholder} inputMode={inputMode} className={input} />
    </label>
  );
}

type Address = { first_name: string; last_name: string; line1: string; line2: string; postal_code: string; city: string; country: string };
const empty: Address = { first_name: '', last_name: '', line1: '', line2: '', postal_code: '', city: '', country: 'PT' };

function AddressFields({ prefix, a, set }: { prefix: string; a: Address; set: (a: Address) => void }) {
  const f = (k: keyof Address) => (v: string) => set({ ...a, [k]: v });
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Text label="Nome" name={`${prefix}first_name`} value={a.first_name} onChange={f('first_name')} required autoComplete={`${prefix}given-name`} />
      <Text label="Apelido" name={`${prefix}last_name`} value={a.last_name} onChange={f('last_name')} required autoComplete={`${prefix}family-name`} />
      <Text label="Morada" name={`${prefix}line1`} value={a.line1} onChange={f('line1')} required autoComplete={`${prefix}address-line1`}
        placeholder="Rua, número" className="sm:col-span-2" />
      <Text label="Andar, porta (opcional)" name={`${prefix}line2`} value={a.line2} onChange={f('line2')} autoComplete={`${prefix}address-line2`} className="sm:col-span-2" />
      <Text label="Código postal" name={`${prefix}postal_code`} value={a.postal_code} required autoComplete={`${prefix}postal-code`}
        inputMode={a.country === 'PT' ? 'numeric' : undefined}
        onChange={(v) => {
          // 1000001 → 1000-001 em Portugal
          const pt = a.country === 'PT' ? v.replace(/[^\d-]/g, '').replace(/^(\d{4})(\d)/, '$1-$2').slice(0, 8) : v;
          set({ ...a, postal_code: pt });
        }}
        placeholder={a.country === 'PT' ? '1000-001' : ''} />
      <Text label="Localidade" name={`${prefix}city`} value={a.city} onChange={f('city')} required autoComplete={`${prefix}address-level2`} />
      <label className="flex flex-col gap-1.5 sm:col-span-2">
        <span className="text-[13px] font-medium text-slate-700">País <span className="text-red-600">*</span></span>
        <select value={a.country} onChange={(e) => set({ ...a, country: e.target.value })} autoComplete={`${prefix}country`} className={input}>
          {COUNTRIES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
        </select>
      </label>
    </div>
  );
}

export type Prefill = { email: string; phone: string; nif: string; address: Address };

export function CheckoutForm({ slug, base, cart, methods, prefill }: {
  slug: string; base: string; cart: Cart; methods: MethodOption[]; prefill: Prefill | null;
}) {
  const [email, setEmail] = useState(prefill?.email ?? '');
  const [phone, setPhone] = useState(prefill?.phone ?? '');
  const [ship, setShip] = useState<Address>(prefill?.address ?? empty);
  const [billingSame, setBillingSame] = useState(true);
  const [bill, setBill] = useState<Address>(empty);
  const [nif, setNif] = useState(prefill?.nif ?? '');
  const [note, setNote] = useState('');
  const [couponInput, setCouponInput] = useState('');
  const [coupon, setCoupon] = useState('');
  const [giftInput, setGiftInput] = useState('');
  const [giftCard, setGiftCard] = useState('');
  const [rate, setRate] = useState<string | null>(null);
  const [method, setMethod] = useState(methods[0]?.method ?? '');
  const [mbwayPhone, setMbwayPhone] = useState('');
  const [terms, setTerms] = useState(false);
  const [newsletter, setNewsletter] = useState(false);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [quoting, startQuote] = useTransition();
  const [placing, startPlace] = useTransition();
  const seq = useRef(0);

  // Recalcula portes, IVA e totais no servidor sempre que mudam país, código postal, portes, cupão ou cartão-oferta.
  const postalReady = ship.country !== 'PT' || /^\d{4}-\d{3}$/.test(ship.postal_code);
  useEffect(() => {
    const id = ++seq.current;
    const t = setTimeout(() => startQuote(async () => {
      const r = await getQuote(slug, {
        country: ship.country, postal_code: postalReady ? ship.postal_code : '1000-000',
        shipping_rate_id: rate, coupon_code: coupon, gift_card_code: giftCard, email,
      });
      if (id !== seq.current) return;
      if (r.ok) setQuote(r.quote); else setError(r.error);
    }), 250);
    return () => clearTimeout(t);
  }, [slug, ship.country, ship.postal_code, postalReady, rate, coupon, giftCard, email]);

  // Guarda o e-mail no cesto: se a compra não for concluída, a loja pode enviar um lembrete.
  useEffect(() => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return;
    const t = setTimeout(() => { void saveCartEmail(slug, email); }, 1200);
    return () => clearTimeout(t);
  }, [slug, email]);

  const selectedRate = quote?.shipping_rate?.id ?? null;
  const utm = useMemo(() => {
    if (typeof window === 'undefined') return {};
    const q = new URLSearchParams(window.location.search);
    let stored: Record<string, string> = {};
    try { stored = JSON.parse(sessionStorage.getItem('utm') ?? '{}'); } catch { /* sem storage */ }
    const fromUrl = Object.fromEntries(['utm_source', 'utm_medium', 'utm_campaign'].flatMap((k) => (q.get(k) ? [[k.replace('utm_', ''), q.get(k)!]] : [])));
    return { ...stored, ...fromUrl };
  }, []);

  const coveredByGiftCard = Boolean(quote && quote.payable_cents === 0 && quote.total_cents >= 0);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!terms) return setError('Tem de aceitar os Termos e Condições.');
    if (!coveredByGiftCard && method === 'mbway' && !/^9[1236]\d{7}$/.test(mbwayPhone.replace(/\D/g, '').slice(-9))) {
      return setError('Indique o número de telemóvel MB WAY.');
    }
    startPlace(async () => {
      const r = await placeOrder(slug, {
        email, phone, nif: nif || undefined, customer_note: note || undefined, newsletter, accept_terms: terms,
        shipping_address: ship, billing_address: billingSame ? null : bill,
        shipping_rate_id: selectedRate, coupon_code: coupon || undefined, gift_card_code: giftCard || undefined,
        payment_method: coveredByGiftCard ? '' : method,
        mbway_phone: mbwayPhone, utm,
      });
      if (r.ok) window.location.assign(r.redirect);
      else setError(r.error);
    });
  }

  const blocking = quote?.errors?.[0];

  return (
    <form onSubmit={submit} className="mt-5 grid gap-4 sm:mt-6 sm:gap-8 lg:grid-cols-[1fr_380px]">
      {/* Telemóvel: o total à vista desde o início; tocar mostra os artigos. O resumo completo fica junto ao botão de pagar. */}
      <details className="group rounded-card border border-line bg-surface lg:hidden">
        <summary className="flex min-h-13 cursor-pointer list-none items-center gap-2 px-4 text-sm font-semibold [&::-webkit-details-marker]:hidden">
          {cart.count} {cart.count === 1 ? 'artigo' : 'artigos'} <ChevronDown className="size-4 text-muted transition group-open:rotate-180" aria-hidden />
          <span className="tnum ml-auto font-display text-lg">{formatPrice(quote?.total_cents ?? cart.subtotal_cents)}</span>
        </summary>
        <ul className="space-y-2 border-t border-line px-4 py-3 text-sm">
          {cart.items.map((i) => (
            <li key={i.item_id} className="flex justify-between gap-3">
              <span className="min-w-0">{i.quantity} × {i.name}</span>
              <span className="tnum shrink-0">{formatPrice(i.line_total_cents)}</span>
            </li>
          ))}
        </ul>
      </details>

      <div className="space-y-4 sm:space-y-6">
        <section className="rounded-card border border-line bg-surface p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold">1. Contacto</h2>
            {!prefill && (
              <p className="text-sm text-muted">Já tem conta?{' '}
                <Link href={`${base}/conta/entrar?next=${encodeURIComponent(`${base}/checkout`)}`} className="font-semibold text-cobalt hover:underline">Entrar</Link>
              </p>
            )}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Text label="E-mail" name="email" type="email" value={email} onChange={setEmail} required autoComplete="email" inputMode="email"
              placeholder="para o recibo e o seguimento" />
            <Text label="Telemóvel" name="phone" type="tel" value={phone} onChange={setPhone} required autoComplete="tel" inputMode="tel" placeholder="912 345 678" />
          </div>
        </section>

        <section className="rounded-card border border-line bg-surface p-4 sm:p-5">
          <h2 className="mb-4 text-lg font-semibold">2. Morada de entrega</h2>
          <AddressFields prefix="shipping " a={ship} set={setShip} />
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Text label="NIF (opcional, para a fatura)" name="nif" value={nif} onChange={(v) => setNif(v.replace(/\s/g, '').slice(0, 20))} inputMode="numeric" />
          </div>
          <label className="mt-2 flex min-h-11 items-center gap-2.5 text-sm sm:mt-4">
            <input type="checkbox" checked={billingSame} onChange={(e) => setBillingSame(e.target.checked)} className="size-4 accent-ink" />
            A morada de faturação é a mesma
          </label>
          {!billingSame && <div className="mt-4"><AddressFields prefix="billing " a={bill} set={setBill} /></div>}
        </section>

        <section className="rounded-card border border-line bg-surface p-4 sm:p-5">
          <h2 className="mb-4 text-lg font-semibold">3. Envio</h2>
          {!quote ? <p className="text-sm text-muted">A calcular…</p> : quote.shipping_options.length === 0 ? (
            <p className="rounded-lg bg-amber-soft p-3 text-sm text-amber">Ainda não enviamos para esta morada.</p>
          ) : (
            <div className="space-y-2">
              {quote.shipping_options.map((o) => (
                <label key={o.id} className={cn('flex cursor-pointer items-center justify-between gap-3 rounded-xl border p-3.5 sm:p-4',
                  selectedRate === o.id ? 'border-ink bg-canvas' : 'border-line')}>
                  <span className="flex items-center gap-3">
                    <input type="radio" name="rate" checked={selectedRate === o.id} onChange={() => setRate(o.id)} className="size-4 accent-ink" />
                    <span>
                      <span className="block font-semibold">{o.name}</span>
                      {o.min_days != null && <span className="text-sm text-muted">{o.min_days}{o.max_days && o.max_days !== o.min_days ? `–${o.max_days}` : ''} dia(s) úteis</span>}
                    </span>
                  </span>
                  <span className="tnum text-right">
                    {o.price_cents === 0 ? <strong className="text-emerald">Grátis</strong> : <strong>{formatPrice(o.price_cents)}</strong>}
                    {o.price_cents === 0 && o.original_cents > 0 && <span className="block text-xs text-muted line-through">{formatPrice(o.original_cents)}</span>}
                  </span>
                </label>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-card border border-line bg-surface p-4 sm:p-5">
          <h2 className="mb-4 text-lg font-semibold">4. Pagamento</h2>
          {coveredByGiftCard ? (
            <p className="rounded-lg bg-emerald-soft p-3 text-sm font-medium text-emerald">
              Encomenda coberta na totalidade pelo cartão-oferta. Não é necessário pagamento adicional.
            </p>
          ) : methods.length === 0 ? (
            <p className="rounded-lg bg-amber-soft p-3 text-sm text-amber">Esta loja ainda não tem pagamentos ativos.</p>
          ) : (
            <div className="space-y-2">
              {methods.map((m) => (
                <label key={m.method} className={cn('flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 sm:p-4',
                  method === m.method ? 'border-cobalt bg-sky-50/60 ring-1 ring-cobalt' : 'border-line')}>
                  <input type="radio" name="method" checked={method === m.method} onChange={() => setMethod(m.method)} className="mt-1 size-4 accent-ink" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 font-semibold">{m.label}
                      {m.sandbox && <span className="rounded bg-amber-soft px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber">teste</span>}</span>
                    <span className="text-sm text-muted">{m.detail}</span>
                    {m.method === 'mbway' && method === 'mbway' && (
                      <input value={mbwayPhone} onChange={(e) => setMbwayPhone(e.target.value)} placeholder="Telemóvel MB WAY (9 dígitos)"
                        inputMode="tel" autoComplete="tel-national" className={cn(input, 'mt-3 bg-white')} aria-label="Telemóvel MB WAY" />
                    )}
                  </span>
                </label>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-card border border-line bg-surface p-4 sm:p-5">
          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] font-medium text-slate-700">Nota para a loja (opcional)</span>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={1000}
              className="rounded-lg border border-line-strong bg-canvas px-3 py-2 text-[15px] focus:border-ink focus:outline-none" />
          </label>
        </section>
      </div>

      <aside className="h-fit space-y-4 rounded-card border border-line bg-surface p-4 sm:p-5 lg:sticky lg:top-24">
        <h2 className="text-lg font-semibold">Resumo</h2>
        <ul className="space-y-2 text-sm">
          {cart.items.map((i) => (
            <li key={i.item_id} className="flex justify-between gap-3">
              <span className="min-w-0">{i.quantity} × {i.name}<span className="text-muted">{Object.values(i.options ?? {}).length ? ` · ${Object.values(i.options).join(' · ')}` : ''}</span></span>
              <span className="tnum shrink-0">{formatPrice(i.line_total_cents)}</span>
            </li>
          ))}
        </ul>

        <div className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <Tag className="absolute top-3 left-3 size-4 text-muted" aria-hidden />
            <input value={couponInput} onChange={(e) => setCouponInput(e.target.value.toUpperCase())} placeholder="Código de desconto"
              aria-label="Código de desconto" className={cn(input, 'pl-9 uppercase')} />
          </div>
          <button type="button" onClick={() => setCoupon(couponInput.trim())}
            className="rounded-lg border border-line-strong px-4 text-sm font-semibold hover:bg-elevated">Aplicar</button>
        </div>
        {quote?.coupon && (
          <p className={cn('text-sm', quote.coupon.valid ? 'text-emerald' : 'text-red-700')}>{quote.coupon.code}: {quote.coupon.message}</p>
        )}
        {!quote?.coupon && quote?.auto_discount && (
          <p className="rounded-lg bg-emerald-soft px-3 py-2 text-xs font-medium text-emerald">
            Promoção automática aplicada: <strong>{quote.auto_discount.title}</strong>
          </p>
        )}

        <div className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <Gift className="absolute top-3 left-3 size-4 text-muted" aria-hidden />
            <input value={giftInput} onChange={(e) => setGiftInput(e.target.value.toUpperCase())} placeholder="Cartão-oferta"
              aria-label="Cartão-oferta" className={cn(input, 'pl-9 uppercase')} />
          </div>
          <button type="button" onClick={() => setGiftCard(giftInput.trim())}
            className="rounded-lg border border-line-strong px-4 text-sm font-semibold hover:bg-elevated">Aplicar</button>
        </div>
        {quote?.gift_card && (
          <p className={cn('text-sm', quote.gift_card.valid ? 'text-emerald' : 'text-red-700')}>
            {quote.gift_card.code}: {quote.gift_card.message}
            {quote.gift_card.valid && quote.gift_card.remaining_cents > 0 && ` (ficam ${formatPrice(quote.gift_card.remaining_cents)} no cartão)`}
          </p>
        )}

        <dl className={cn('space-y-2 border-t border-line pt-4 text-sm transition-opacity', quoting && 'opacity-60')}>
          <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd className="tnum">{formatPrice(quote?.subtotal_cents ?? cart.subtotal_cents)}</dd></div>
          {!!quote?.discount_cents && <div className="flex justify-between text-emerald"><dt>Desconto</dt><dd className="tnum">−{formatPrice(quote.discount_cents)}</dd></div>}
          <div className="flex justify-between"><dt className="text-muted">Portes</dt>
            <dd className="tnum">{!quote || !postalReady ? '—' : quote.shipping_cents === 0 ? 'Grátis' : formatPrice(quote.shipping_cents)}</dd></div>
          <div className="flex justify-between border-t border-line pt-3 text-base font-semibold"><dt>Total</dt>
            <dd className="tnum font-display text-xl">{formatPrice(quote?.total_cents ?? cart.subtotal_cents)}</dd></div>
          {!!quote?.gift_card_cents && (
            <>
              <div className="flex justify-between text-emerald"><dt>Cartão-oferta</dt><dd className="tnum">−{formatPrice(quote.gift_card_cents)}</dd></div>
              <div className="flex justify-between font-semibold"><dt>Valor a pagar</dt><dd className="tnum">{formatPrice(quote.payable_cents)}</dd></div>
            </>
          )}
          <p className="text-xs text-muted">
            {quote?.tax_mode === 'export' ? 'Exportação: isento de IVA (podem aplicar-se taxas alfandegárias no destino).'
              : `Inclui ${formatPrice(quote?.tax_cents ?? 0)} de IVA.`}
          </p>
        </dl>

        <label className="flex items-start gap-2.5 py-1 text-sm">
          <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} className="mt-0.5 size-4 accent-ink" required />
          <span>Li e aceito os <Link href={`${base}/termos`} className="underline" target="_blank">Termos e Condições</Link> e a <Link href={`${base}/privacidade`} className="underline" target="_blank">Política de Privacidade</Link>. *</span>
        </label>
        <label className="flex items-start gap-2.5 py-1 text-sm text-muted">
          <input type="checkbox" checked={newsletter} onChange={(e) => setNewsletter(e.target.checked)} className="mt-0.5 size-4 accent-ink" />
          Quero receber novidades e promoções por e-mail.
        </label>

        {(error || (blocking && postalReady)) && (
          <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error ?? blocking}</p>
        )}
        <button type="submit" disabled={placing || !quote || !!blocking || (!coveredByGiftCard && methods.length === 0)}
          className="flex h-13 w-full items-center justify-center gap-2 rounded-lg bg-ink font-semibold sm:h-12 text-white transition hover:opacity-90 disabled:opacity-60">
          <Lock className="size-4" /> {placing ? 'A processar…' : coveredByGiftCard ? 'Concluir encomenda' : `Pagar ${formatPrice(quote?.payable_cents ?? quote?.total_cents ?? cart.subtotal_cents)}`}
        </button>
        <p className="text-center text-xs text-muted">Pagamento processado por ifthenpay e Stripe. Não guardamos dados do cartão.</p>
      </aside>
    </form>
  );
}
