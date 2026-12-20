'use client';

import { useActionState } from 'react';
import { ActionForm, Field, FormMessage, MiniSubmit } from '@/components/form-ui';
import { confirmTransferAction, rejectTransferAction, reopenTransferAction } from '../actions';

export function ConfirmTransferForm({ id, summary }: { id: string; summary: string }) {
  const [state, action] = useActionState(confirmTransferAction.bind(null, id), {});
  return (
    <ActionForm action={() => { if (window.confirm(`O dinheiro já está na conta da Brivon?\n${summary}`)) action(); }} state={state} className="grid gap-2">
      <div><MiniSubmit variant="primary">Confirmar pagamento</MiniSubmit></div>
      <FormMessage state={state} />
    </ActionForm>
  );
}

export function RejectTransferForm({ id }: { id: string }) {
  const [state, action] = useActionState(rejectTransferAction.bind(null, id), {});
  return (
    <details>
      <summary className="flex h-11 cursor-pointer md:h-8 items-center text-xs font-semibold text-red-700">Recusar</summary>
      <ActionForm action={action} state={state} className="mt-2 grid gap-2">
        <Field label="Motivo (a empresa recebe-o por e-mail)" name="reason" required />
        <div><MiniSubmit variant="danger">Recusar pagamento</MiniSubmit></div>
        <FormMessage state={state} />
      </ActionForm>
    </details>
  );
}

export function ReopenTransferForm({ id }: { id: string }) {
  const [state, action] = useActionState(reopenTransferAction.bind(null, id), {});
  return (
    <ActionForm action={() => action()} state={state} className="grid gap-2">
      <div><MiniSubmit>Reabrir por 7 dias</MiniSubmit></div>
      <FormMessage state={state} />
    </ActionForm>
  );
}
