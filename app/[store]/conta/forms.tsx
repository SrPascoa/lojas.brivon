'use client';

import { useActionState, useEffect, useState } from 'react';
import { ActionForm, useFormPending } from '@/components/form-ui';
import type { ActionState } from '@/lib/auth';
import { cn } from '@/lib/utils';
import { RotateCcw, Star } from 'lucide-react';
import { buyAgain, eraseMyData, requestPasswordReset, saveAddress, setNewPassword, signIn, signInWithGoogle, signUp, submitReview, updateProfile } from './actions';
import { COUNTRIES } from '@/lib/countries';

const input = 'h-11 w-full rounded-lg border border-line-strong bg-canvas px-3 text-[15px] focus:border-ink focus:outline-none focus:ring-[3px] focus:ring-line';

function Input({ label, className, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className={cn('flex flex-col gap-1.5', className)}>
      <span className="text-[13px] font-medium text-slate-700">{label}</span>
      <input {...props} className={input} />
    </label>
  );
}

function Submit({ children, variant = 'primary' }: { children: React.ReactNode; variant?: 'primary' | 'outline' }) {
  const pending = useFormPending();
  return (
    <button disabled={pending} className={cn('inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg px-5 text-sm font-semibold transition disabled:opacity-60',
      variant === 'primary' ? 'bg-ink text-white hover:brightness-125' : 'border border-line-strong bg-surface hover:bg-elevated')}>
      {pending ? 'Um momento…' : children}
    </button>
  );
}

function Message({ state }: { state: ActionState }) {
  if (state.error) return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>;
  if (!state.ok) return null;
  return (
    <div role="status" className="rounded-lg bg-emerald-soft px-3 py-2 text-sm text-emerald">
      <p>{state.ok}</p>
      {state.link && <a href={state.link} className="mt-1 block break-all font-semibold underline">{state.link}</a>}
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.5 5.5 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.7z" />
      <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8l4-3.1z" />
      <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z" />
    </svg>
  );
}

type Tab = 'entrar' | 'registo' | 'recuperar';

export function AuthPanel({ slug, base, next, google, initialTab, initialMessage }: {
  slug: string; base: string; next: string; google: boolean; initialTab: Tab; initialMessage?: ActionState;
}) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [login, loginAction] = useActionState(signIn.bind(null, slug), initialMessage ?? {});
  const [register, registerAction] = useActionState(signUp.bind(null, slug), {});
  const [reset, resetAction] = useActionState(requestPasswordReset.bind(null, slug), {});

  return (
    <div className="rounded-card border border-line bg-surface p-4 sm:p-8">
      {tab !== 'recuperar' && (
        <div role="tablist" className="mb-5 grid grid-cols-2 rounded-lg sm:mb-6 bg-elevated p-1 text-sm font-semibold">
          {(['entrar', 'registo'] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
              className={cn('h-11 rounded-md transition sm:h-10', tab === t ? 'bg-surface shadow-sm' : 'text-muted hover:text-ink')}>
              {t === 'entrar' ? 'Entrar' : 'Criar conta'}
            </button>
          ))}
        </div>
      )}

      {google && tab !== 'recuperar' && (
        <>
          <form action={signInWithGoogle.bind(null, slug)}>
            <input type="hidden" name="next" value={next} />
            <Submit variant="outline"><GoogleIcon /> Continuar com Google</Submit>
          </form>
          <p className="my-5 flex items-center gap-3 text-xs text-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">ou com e-mail</p>
        </>
      )}

      {tab === 'entrar' && (
        <ActionForm action={loginAction} state={login} className="grid gap-4">
          <input type="hidden" name="next" value={next} />
          <Input label="E-mail" name="email" type="email" required autoComplete="email" />
          <Input label="Palavra-passe" name="password" type="password" required autoComplete="current-password" />
          <Message state={login} />
          <Submit>Entrar</Submit>
          <button type="button" onClick={() => setTab('recuperar')} className="justify-self-start py-2.5 text-sm text-cobalt hover:underline sm:py-0">
            Esqueceu-se da palavra-passe?
          </button>
        </ActionForm>
      )}

      {tab === 'registo' && (
        <ActionForm action={registerAction} state={register} className="grid gap-4 sm:grid-cols-2">
          <input type="hidden" name="next" value={next} />
          <Input label="Nome" name="first_name" required autoComplete="given-name" />
          <Input label="Apelido" name="last_name" autoComplete="family-name" />
          <Input label="E-mail" name="email" type="email" required autoComplete="email" className="sm:col-span-2" />
          <Input label="Palavra-passe (mín. 8 caracteres)" name="password" type="password" required minLength={8} autoComplete="new-password" className="sm:col-span-2" />
          <div className="sm:col-span-2 grid gap-4">
            <Message state={register} />
            <Submit>Criar conta</Submit>
            <p className="text-xs text-muted">
              Ao criar conta aceita os <a href={`${base}/termos`} className="underline">Termos</a> e a{' '}
              <a href={`${base}/privacidade`} className="underline">Política de Privacidade</a>. Se já comprou como convidado com este e-mail,
              as encomendas aparecem na conta depois de confirmar o e-mail.
            </p>
          </div>
        </ActionForm>
      )}

      {tab === 'recuperar' && (
        <ActionForm action={resetAction} state={reset} className="grid gap-4">
          <h2 className="text-lg font-semibold">Recuperar palavra-passe</h2>
          <p className="text-sm text-muted">Indique o e-mail da conta. Enviamos um link para definir uma nova palavra-passe.</p>
          <Input label="E-mail" name="email" type="email" required autoComplete="email" />
          <Message state={reset} />
          <Submit>Enviar link</Submit>
          <button type="button" onClick={() => setTab('entrar')} className="justify-self-start py-2.5 text-sm text-cobalt hover:underline sm:py-0">← Voltar</button>
        </ActionForm>
      )}
    </div>
  );
}

export function ProfileForm({ slug, customer }: {
  slug: string; customer: { first_name: string | null; last_name: string | null; phone: string | null; nif: string | null };
}) {
  const [state, action] = useActionState(updateProfile.bind(null, slug), {});
  return (
    <ActionForm action={action} state={state} className="grid gap-4 sm:grid-cols-2">
      <Input label="Nome" name="first_name" defaultValue={customer.first_name ?? ''} autoComplete="given-name" />
      <Input label="Apelido" name="last_name" defaultValue={customer.last_name ?? ''} autoComplete="family-name" />
      <Input label="Telemóvel" name="phone" type="tel" defaultValue={customer.phone ?? ''} autoComplete="tel" />
      <Input label="NIF (para faturas)" name="nif" defaultValue={customer.nif ?? ''} inputMode="numeric" />
      <div className="grid gap-3 sm:col-span-2 sm:justify-items-start">
        <Message state={state} />
        <div className="w-full sm:w-auto"><Submit>Guardar</Submit></div>
      </div>
    </ActionForm>
  );
}

export function NewPasswordForm({ slug }: { slug: string }) {
  const [state, action] = useActionState(setNewPassword.bind(null, slug), {});
  return (
    <ActionForm action={action} state={state} className="grid gap-4">
      <Input label="Nova palavra-passe (mín. 8 caracteres)" name="password" type="password" required minLength={8} autoComplete="new-password" />
      <Input label="Repetir palavra-passe" name="confirm" type="password" required minLength={8} autoComplete="new-password" />
      <Message state={state} />
      <Submit>Guardar palavra-passe</Submit>
    </ActionForm>
  );
}

export function BuyAgainButton({ slug, orderId }: { slug: string; orderId: string }) {
  const [state, action] = useActionState(buyAgain.bind(null, slug, orderId), {});
  return (
    <ActionForm action={action} state={state} className="grid gap-2">
      <Submit variant="outline"><RotateCcw className="size-4" aria-hidden /> Comprar novamente</Submit>
      {state.error && <p role="alert" className="text-xs text-red-700">{state.error}</p>}
    </ActionForm>
  );
}

export function ReviewForm({ slug, productId, productName }: { slug: string; productId: string; productName: string }) {
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(0);
  const [state, action] = useActionState(submitReview.bind(null, slug, productId), {});
  if (state.ok) return <p className="text-sm text-emerald">{state.ok}</p>;
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-cobalt hover:underline sm:min-h-0">
        <Star className="size-4" aria-hidden /> Avaliar produto
      </button>
    );
  }
  return (
    <ActionForm action={action} state={state} className="mt-2 grid gap-3 rounded-lg border border-line bg-canvas p-4">
      <fieldset>
        <legend className="text-[13px] font-medium text-slate-700">Que nota dá a {productName}?</legend>
        <div className="mt-1 flex gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="cursor-pointer py-1.5 sm:py-0" title={`${n} ${n === 1 ? 'estrela' : 'estrelas'}`}>
              <input type="radio" name="rating" value={n} className="sr-only" onChange={() => setRating(n)} required />
              <Star className={cn('size-9 text-amber transition sm:size-7', n <= rating ? 'fill-current' : 'fill-none opacity-50')} aria-hidden />
              <span className="sr-only">{n} {n === 1 ? 'estrela' : 'estrelas'}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <Input label="Título (opcional)" name="title" maxLength={120} />
      <label className="flex flex-col gap-1.5">
        <span className="text-[13px] font-medium text-slate-700">A sua opinião (opcional)</span>
        <textarea name="body" rows={3} maxLength={2000} className="w-full rounded-lg border border-line-strong bg-canvas px-3 py-2 text-[15px] focus:border-ink focus:outline-none focus:ring-[3px] focus:ring-line" />
      </label>
      <Message state={state} />
      <div className="flex gap-2">
        <div className="w-auto"><Submit>Enviar avaliação</Submit></div>
        <button type="button" onClick={() => setOpen(false)} className="h-11 px-3 text-sm text-muted hover:text-ink">Cancelar</button>
      </div>
    </ActionForm>
  );
}

export type AddressValue = {
  id?: string; label: string | null; first_name: string; last_name: string; company: string | null; line1: string; line2: string | null;
  postal_code: string; city: string; country_code: string; phone: string | null; is_default_shipping: boolean;
};

export function AddressForm({ slug, address, onDone }: { slug: string; address?: AddressValue; onDone?: () => void }) {
  const [state, action] = useActionState(saveAddress.bind(null, slug, address?.id ?? null), {});
  const [country, setCountry] = useState(address?.country_code ?? 'PT');
  useEffect(() => { if (state.ok) onDone?.(); }, [state, onDone]);
  return (
    <ActionForm action={action} state={state} reset={!address} className="grid gap-4 sm:grid-cols-2">
      <Input label="Nome da morada (opcional)" name="label" defaultValue={address?.label ?? ''} placeholder="Casa, Trabalho…" className="sm:col-span-2" />
      <Input label="Nome" name="first_name" required defaultValue={address?.first_name} autoComplete="given-name" />
      <Input label="Apelido" name="last_name" required defaultValue={address?.last_name} autoComplete="family-name" />
      <Input label="Empresa (opcional)" name="company" defaultValue={address?.company ?? ''} autoComplete="organization" className="sm:col-span-2" />
      <Input label="Morada" name="line1" required defaultValue={address?.line1} autoComplete="address-line1" placeholder="Rua, número" className="sm:col-span-2" />
      <Input label="Andar, porta (opcional)" name="line2" defaultValue={address?.line2 ?? ''} autoComplete="address-line2" className="sm:col-span-2" />
      <Input label="Código postal" name="postal_code" required defaultValue={address?.postal_code} autoComplete="postal-code"
        placeholder={country === 'PT' ? '1000-001' : ''} pattern={country === 'PT' ? '\\d{4}-\\d{3}' : undefined} title={country === 'PT' ? 'Formato 1000-001' : undefined} />
      <Input label="Localidade" name="city" required defaultValue={address?.city} autoComplete="address-level2" />
      <label className="flex flex-col gap-1.5">
        <span className="text-[13px] font-medium text-slate-700">País</span>
        <select name="country" value={country} onChange={(e) => setCountry(e.target.value)} autoComplete="country" className={input}>
          {COUNTRIES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
        </select>
      </label>
      <Input label="Telemóvel (opcional)" name="phone" type="tel" defaultValue={address?.phone ?? ''} autoComplete="tel" />
      <label className="flex min-h-11 items-center gap-2.5 text-sm sm:col-span-2 sm:min-h-0">
        <input type="checkbox" name="is_default_shipping" defaultChecked={address?.is_default_shipping ?? false} className="size-4 accent-[var(--color-emerald)]" />
        Usar como morada principal no checkout
      </label>
      <div className="grid gap-3 sm:col-span-2 sm:justify-items-start">
        <Message state={state} />
        <div className="flex gap-2">
          <Submit>Guardar morada</Submit>
          {onDone && <button type="button" onClick={onDone} className="px-3 text-sm text-muted hover:text-ink">Cancelar</button>}
        </div>
      </div>
    </ActionForm>
  );
}

export function EraseForm({ slug }: { slug: string }) {
  const [state, action] = useActionState(eraseMyData.bind(null, slug), {});
  return (
    <ActionForm action={action} state={state} className="grid gap-3 sm:max-w-sm">
      <Input label='Escreva "APAGAR" para confirmar' name="confirm" required autoComplete="off" />
      <Message state={state} />
      <button className="inline-flex h-11 items-center justify-center rounded-lg bg-red-700 px-5 text-sm font-semibold text-white hover:bg-red-800">
        Apagar os meus dados
      </button>
    </ActionForm>
  );
}
