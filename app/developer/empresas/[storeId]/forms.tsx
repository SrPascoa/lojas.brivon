'use client';

import { useActionState } from 'react';
import { ActionForm, Field, FormMessage, MiniSubmit, SubmitButton, TextareaField } from '@/components/form-ui';
import { extendTrialAction, memberAccessLinkAction, setStoreInternalAction, setStoreOwnerAction, startSupportAction } from '../../actions';

export function SupportStartForm({ storeId }: { storeId: string }) {
  const [state, action] = useActionState(startSupportAction.bind(null, storeId), {});
  return (
    <ActionForm action={action} state={state} className="grid gap-3">
      <TextareaField label="Motivo do acesso" name="reason" rows={2}
        placeholder="Ex.: Pedido da empresa por e-mail: encomenda #00042 não aparece como paga."
        hint="Obrigatório. Fica registado e o owner da loja vê-o nas Definições." />
      <FormMessage state={state} />
      <div><SubmitButton>Entrar em modo suporte (60 min, só leitura)</SubmitButton></div>
    </ActionForm>
  );
}

export function StoreOwnerForm({ storeId }: { storeId: string }) {
  const [state, action] = useActionState(setStoreOwnerAction.bind(null, storeId), {});
  return (
    <ActionForm action={action} state={state} reset className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
      <Field label="Trocar o owner (CEO)" name="email" type="email" required placeholder="novo.ceo@empresa.pt"
        hint="O novo owner recebe um convite se ainda não tiver conta. Os owners atuais passam a administradores." />
      <div className="sm:pb-6"><SubmitButton variant="secondary">Definir owner</SubmitButton></div>
      {(state.ok || state.error) && <div className="sm:col-span-2"><FormMessage state={state} /></div>}
    </ActionForm>
  );
}

export function AccessLinkButton({ storeId, userId, label }: { storeId: string; userId: string; label: string }) {
  const [state, action] = useActionState(memberAccessLinkAction.bind(null, storeId, userId), {});
  return (
    <ActionForm action={action} state={state} className="flex flex-col gap-2 sm:items-end">
      <MiniSubmit>{label}</MiniSubmit>
      {(state.ok || state.error) && <div className="w-full max-w-md text-left"><FormMessage state={state} /></div>}
    </ActionForm>
  );
}

export function ExtendTrialForm({ storeId }: { storeId: string }) {
  const [state, action] = useActionState(extendTrialAction.bind(null, storeId), {});
  return (
    <ActionForm action={action} state={state} className="grid gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-full sm:w-44"><Field label="Dias de experiência a dar" name="days" inputMode="numeric" defaultValue="14" required /></div>
        <SubmitButton variant="secondary">Prolongar experiência</SubmitButton>
      </div>
      <FormMessage state={state} />
    </ActionForm>
  );
}

export function InternalToggle({ storeId, internal }: { storeId: string; internal: boolean }) {
  const [state, action] = useActionState(setStoreInternalAction.bind(null, storeId, !internal), {});
  return (
    <ActionForm action={() => action()} state={state} className="grid gap-2">
      <div><MiniSubmit>{internal ? 'Voltar a contar como empresa' : 'Marcar como loja interna'}</MiniSubmit></div>
      <FormMessage state={state} />
    </ActionForm>
  );
}

/** Suspender fecha a loja ao público: pede confirmação. */
export function StoreStatusButton({ name, active, action }: { name: string; active: boolean; action: () => Promise<void> }) {
  return (
    <form action={action} onSubmit={(e) => { if (active && !window.confirm(`Suspender ${name}? A loja deixa de estar visível ao público.`)) e.preventDefault(); }}>
      <SubmitButton variant="secondary">{active ? 'Suspender loja' : 'Publicar loja'}</SubmitButton>
    </form>
  );
}
