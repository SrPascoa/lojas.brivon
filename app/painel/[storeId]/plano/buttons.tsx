'use client';

import { useActionState, useState } from 'react';
import { ActionForm, Field, FormMessage, SubmitButton, useFormPending } from '@/components/form-ui';
import { cn } from '@/lib/utils';
import { choosePlan, requestTransfer, uploadTransferProof } from './actions';

function Submit({ children, primary }: { children: React.ReactNode; primary: boolean }) {
  const pending = useFormPending();
  return (
    <button type="submit" disabled={pending} className={cn(
      'flex h-11 w-full items-center justify-center rounded-lg text-sm font-semibold transition disabled:opacity-60',
      primary ? 'bg-gradient-to-r from-brivon-orange to-brivon-blue text-white hover:brightness-110' : 'border border-line-strong bg-surface hover:bg-elevated',
    )}>
      {pending ? 'A abrir…' : children}
    </button>
  );
}

export function ChoosePlanButton({ storeId, planCode, label, primary, confirm }: {
  storeId: string; planCode: string; label: string; primary: boolean; confirm?: string;
}) {
  const [state, action] = useActionState(choosePlan.bind(null, storeId, planCode), {});
  return (
    <ActionForm action={() => { if (!confirm || window.confirm(confirm)) action(); }} state={state}>
      <Submit primary={primary}>{label}</Submit>
      {state.error && <p role="alert" className="mt-2 text-xs text-red-700">{state.error}</p>}
      {state.ok && <p role="status" className="mt-2 text-xs text-emerald">{state.ok}</p>}
    </ActionForm>
  );
}

function TransferSubmit({ children }: { children: React.ReactNode }) {
  const pending = useFormPending();
  return (
    <button type="submit" disabled={pending} className="w-full text-center text-xs font-semibold text-brivon-blue hover:underline disabled:opacity-60">
      {pending ? 'A criar o pedido…' : children}
    </button>
  );
}

export function TransferButton({ storeId, planCode, label, confirm }: { storeId: string; planCode: string; label: string; confirm: string }) {
  const [state, action] = useActionState(requestTransfer.bind(null, storeId, planCode), {});
  return (
    <ActionForm action={() => { if (window.confirm(confirm)) action(); }} state={state} className="mt-3">
      <TransferSubmit>{label}</TransferSubmit>
      {state.error && <p role="alert" className="mt-2 text-xs text-red-700">{state.error}</p>}
      {state.ok && <p role="status" className="mt-2 text-xs text-emerald">{state.ok}</p>}
    </ActionForm>
  );
}

export function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button type="button" aria-label={`Copiar ${label}`}
      onClick={() => navigator.clipboard.writeText(value).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }, () => {})}
      className="h-8 shrink-0 rounded-lg border border-line-strong bg-surface px-3 text-xs font-semibold hover:bg-elevated">
      {copied ? 'Copiado' : 'Copiar'}
    </button>
  );
}

export function ProofForm({ storeId, transferId }: { storeId: string; transferId: string }) {
  const [state, action] = useActionState(uploadTransferProof.bind(null, storeId, transferId), {});
  return (
    <ActionForm action={action} state={state} reset className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
      <Field label="Comprovativo (acelera a ativação)" name="proof" type="file" required
        accept="image/jpeg,image/png,image/webp,application/pdf" />
      <SubmitButton>Enviar comprovativo</SubmitButton>
      <div className="sm:col-span-2"><FormMessage state={state} /></div>
    </ActionForm>
  );
}
