'use client';

import { useActionState } from 'react';
import { ActionForm, CheckboxField, Field, FormMessage, MiniSubmit, SubmitButton, TextareaField } from '@/components/form-ui';
import { decideReturn, finishPendingRefund, receiveReturn, refundOrder, retryCreditNote } from './returns-actions';

export function RefundForm({ storeId, orderId, maxInput, returnId, canRestock, provider }: {
  storeId: string; orderId: string; /** "149,00" */ maxInput: string; returnId?: string; canRestock: boolean;
  provider: string;
}) {
  const [state, action] = useActionState(refundOrder.bind(null, storeId, orderId), {});
  return (
    <ActionForm action={action} state={state} className="grid gap-3">
      {returnId && <input type="hidden" name="return_id" value={returnId} />}
      <Field label="Valor a reembolsar" name="amount" defaultValue={maxInput} prefix="€" inputMode="decimal" required
        hint={`Máximo ${maxInput} €. Pode reembolsar só uma parte (ex.: um artigo, ou os portes).`} />
      <Field label="Motivo (interno)" name="reason" placeholder={returnId ? 'Devolução recebida' : 'Cancelada a pedido do cliente'} />
      {canRestock && <CheckboxField label="Repor o stock de todos os artigos" name="restock" defaultChecked={!returnId}
        hint="A encomenda ainda não foi enviada: os artigos voltam a ficar à venda." />}
      <CheckboxField label="Já devolvi o dinheiro por outra via (transferência)" name="manual"
        hint={`Sem esta opção, o dinheiro é devolvido automaticamente pela ${provider}.`} />
      <FormMessage state={state} />
      <div><SubmitButton variant="danger">Reembolsar</SubmitButton></div>
    </ActionForm>
  );
}

export function FinishRefundButton({ storeId, refundId }: { storeId: string; refundId: string }) {
  const [state, action] = useActionState(finishPendingRefund.bind(null, storeId, refundId), {});
  return (
    <ActionForm action={action} state={state} className="flex flex-col gap-1">
      <MiniSubmit>Concluir</MiniSubmit>
      {state.error && <span role="alert" className="text-xs text-red-700">{state.error}</span>}
    </ActionForm>
  );
}

export function RetryCreditNoteButton({ storeId, refundId, label = 'Emitir nota de crédito' }: {
  storeId: string; refundId: string; label?: string;
}) {
  const [state, action] = useActionState(retryCreditNote.bind(null, storeId, refundId), {});
  return (
    <ActionForm action={action} state={state} className="flex flex-col gap-1">
      <MiniSubmit>{label}</MiniSubmit>
      {state.error && <span role="alert" className="text-xs text-red-700">{state.error}</span>}
    </ActionForm>
  );
}

export function DecideReturnForm({ storeId, returnId }: { storeId: string; returnId: string }) {
  const [okState, approve] = useActionState(decideReturn.bind(null, storeId, returnId, true), {});
  const [noState, reject] = useActionState(decideReturn.bind(null, storeId, returnId, false), {});
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <ActionForm action={approve} state={okState} className="grid gap-2">
        <TextareaField label="Instruções para o cliente (opcional)" name="reply" rows={2} placeholder="Envie por CTT para a morada da loja." />
        <FormMessage state={okState} />
        <div><SubmitButton>Aprovar devolução</SubmitButton></div>
      </ActionForm>
      <ActionForm action={reject} state={noState} className="grid gap-2">
        <TextareaField label="Motivo da recusa" name="reply" rows={2} placeholder="Fora do prazo / artigo usado…" />
        <FormMessage state={noState} />
        <div><SubmitButton variant="secondary">Recusar</SubmitButton></div>
      </ActionForm>
    </div>
  );
}

export function ReceiveReturnForm({ storeId, returnId }: { storeId: string; returnId: string }) {
  const [state, action] = useActionState(receiveReturn.bind(null, storeId, returnId), {});
  return (
    <ActionForm action={action} state={state} className="grid gap-2">
      <CheckboxField label="Os artigos estão em condições de venda: repor o stock" name="restock" defaultChecked />
      <FormMessage state={state} />
      <div><SubmitButton>Marcar como recebida</SubmitButton></div>
    </ActionForm>
  );
}
