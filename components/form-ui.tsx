'use client';

import { createContext, useContext, useEffect, useRef, useState, useTransition } from 'react';
import { useFormStatus } from 'react-dom';
import type { ActionState } from '@/lib/auth';

// Estado "a enviar" partilhado pelo ActionForm (o useFormStatus só funciona com <form action>).
const PendingContext = createContext(false);

/**
 * Formulário ligado a uma Server Action que NÃO limpa os campos quando o servidor devolve
 * um erro (o <form action> do React 19 limpa-os sempre). Com `reset`, limpa só em caso de sucesso.
 */
export function ActionForm({
  action, state, reset = false, onReset, className, children,
}: {
  action: (formData: FormData) => void; state?: ActionState; reset?: boolean; onReset?: () => void; className?: string; children: React.ReactNode;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const [pending, startTransition] = useTransition();
  useEffect(() => {
    if (reset && state?.ok) {
      ref.current?.reset();
      onReset?.();
    }
  }, [reset, state, onReset]);
  return (
    <PendingContext.Provider value={pending}>
      <form
        ref={ref}
        className={className}
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          startTransition(() => action(data));
        }}
      >
        {children}
      </form>
    </PendingContext.Provider>
  );
}

/** "A enviar?" dentro de um ActionForm ou de um <form action>. */
export function useFormPending(): boolean {
  const status = useFormStatus();
  const viaContext = useContext(PendingContext);
  return status.pending || viaContext;
}

export function SubmitButton({ children, variant = 'primary' }: { children: React.ReactNode; variant?: 'primary' | 'secondary' | 'danger' }) {
  const pending = useFormPending();
  const styles = {
    primary: 'bg-ink text-white hover:bg-slate-700',
    secondary: 'border border-line-strong bg-surface text-ink hover:bg-elevated',
    danger: 'text-red-700 hover:bg-red-50',
  }[variant];
  return (
    <button
      type="submit"
      disabled={pending}
      className={`inline-flex min-h-11 items-center justify-center rounded-lg px-5 py-2 text-center text-sm font-semibold transition disabled:opacity-60 max-sm:w-full ${styles}`}
    >
      {pending ? 'A processar…' : children}
    </button>
  );
}

export function Field({
  label, name, type = 'text', defaultValue, required, autoComplete, hint, accept, prefix, placeholder, inputMode, multiple,
}: {
  label: string; name: string; type?: string; defaultValue?: string; required?: boolean;
  autoComplete?: string; hint?: string; accept?: string; prefix?: string; placeholder?: string;
  inputMode?: 'decimal' | 'numeric' | 'text'; multiple?: boolean;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[13px] font-medium text-slate-700">{label}</span>
      <span className="flex items-center rounded-lg border border-line-strong bg-canvas focus-within:border-ink focus-within:ring-[3px] focus-within:ring-line">
        {prefix && <span className="max-w-[55%] shrink-0 truncate pl-3 text-sm text-muted">{prefix}</span>}
        <input
          name={name}
          type={type}
          defaultValue={defaultValue}
          required={required}
          autoComplete={autoComplete}
          accept={accept}
          placeholder={placeholder}
          inputMode={inputMode}
          multiple={multiple}
          className="h-11 w-full min-w-0 bg-transparent px-3 text-[15px] outline-none [&[type=file]]:py-1.5 file:mr-3 file:rounded-md file:border-0 file:bg-elevated file:px-3 file:py-1.5 file:text-sm"
        />
      </span>
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </label>
  );
}

export function FormMessage({ state }: { state: ActionState }) {
  if (state.error) return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>;
  if (state.ok) {
    return (
      <div role="status" className="rounded-lg bg-emerald-soft px-3 py-2 text-sm text-emerald">
        <p>{state.ok}</p>
        {state.link && <InviteLink link={state.link} />}
      </div>
    );
  }
  return null;
}

// Link de convite para enviar à pessoa por WhatsApp ou e-mail próprio (quando o e-mail automático não sai).
function InviteLink({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-2 grid gap-1.5 text-ink">
      <p className="text-xs">Envie este link à pessoa (e-mail, WhatsApp…) para definir a palavra-passe. É de uso único e expira em 24 horas. Para enviar convites automáticos por e-mail, configure um SMTP próprio na Supabase.</p>
      <div className="flex gap-2">
        <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} aria-label="Link de convite"
          className="h-11 min-w-0 flex-1 rounded-md border border-line bg-white px-2 font-mono text-xs sm:h-9" />
        <button type="button" onClick={() => navigator.clipboard.writeText(link).then(() => setCopied(true))}
          className="h-11 shrink-0 rounded-md bg-ink px-3 text-xs font-semibold text-white">{copied ? 'Copiado' : 'Copiar'}</button>
      </div>
    </div>
  );
}

const CONTROL = 'rounded-lg border border-line-strong bg-canvas px-3 text-[15px] focus:border-ink focus:outline-none focus:ring-[3px] focus:ring-line';

export function SelectField({
  label, name, defaultValue, options, required, hint, onChange,
}: {
  label: string; name: string; defaultValue?: string; required?: boolean; hint?: string;
  options: { value: string; label: string }[]; onChange?: (value: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[13px] font-medium text-slate-700">{label}</span>
      <select name={name} defaultValue={defaultValue} required={required}
        onChange={onChange ? (e) => onChange(e.currentTarget.value) : undefined}
        className={`h-11 w-full text-ellipsis ${CONTROL}`}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </label>
  );
}

export function TextareaField({
  label, name, defaultValue, rows = 4, hint, placeholder,
}: {
  label: string; name: string; defaultValue?: string; rows?: number; hint?: string; placeholder?: string;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[13px] font-medium text-slate-700">{label}</span>
      <textarea name={name} defaultValue={defaultValue} rows={rows} placeholder={placeholder} className={`w-full py-2 ${CONTROL}`} />
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </label>
  );
}

export function CheckboxField({ label, name, defaultChecked, hint }: { label: string; name: string; defaultChecked?: boolean; hint?: string }) {
  return (
    <label className="flex items-start gap-2.5">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="mt-0.5 size-5 shrink-0 accent-ink" />
      <span className="flex flex-col">
        <span className="text-sm font-medium">{label}</span>
        {hint && <span className="text-xs text-muted">{hint}</span>}
      </span>
    </label>
  );
}

// Botão pequeno para formulários de uma ação (aprovar, ativar, remover…).
export function MiniSubmit({ children, variant = 'secondary' }: { children: React.ReactNode; variant?: 'primary' | 'secondary' | 'danger' }) {
  const status = useFormStatus();
  const viaContext = useContext(PendingContext);
  const pending = status.pending || viaContext;
  const styles = {
    primary: 'bg-ink text-white hover:bg-slate-800',
    secondary: 'border border-line-strong bg-surface hover:bg-elevated',
    danger: 'border border-red-200 bg-surface text-red-700 hover:bg-red-50',
  }[variant];
  return (
    <button type="submit" disabled={pending} className={`inline-flex min-h-10 items-center rounded-lg px-3.5 text-xs md:min-h-8 md:px-3 font-semibold transition disabled:opacity-60 ${styles}`}>
      {pending ? '…' : children}
    </button>
  );
}
