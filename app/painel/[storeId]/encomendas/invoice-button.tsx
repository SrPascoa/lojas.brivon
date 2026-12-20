'use client';

import { useActionState } from 'react';
import { ActionForm, SubmitButton } from '@/components/form-ui';
import { issueOrderInvoice } from './invoice-actions';

export function IssueInvoiceButton({ storeId, orderId, label }: { storeId: string; orderId: string; label: string }) {
  const [state, action] = useActionState(issueOrderInvoice.bind(null, storeId, orderId), {});
  return (
    <ActionForm action={action} state={state} className="mt-3 grid gap-2">
      <SubmitButton variant="secondary">{label}</SubmitButton>
      {state.ok && <span className="text-sm text-emerald">{state.ok}</span>}
      {state.error && <span className="text-sm text-red-700">{state.error}</span>}
    </ActionForm>
  );
}
