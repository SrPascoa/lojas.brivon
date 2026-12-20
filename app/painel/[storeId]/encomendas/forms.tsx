'use client';

import { useActionState } from 'react';
import { ActionForm, Field, FormMessage, MiniSubmit, SelectField, SubmitButton, TextareaField } from '@/components/form-ui';
import { addShipment, changeStatus, generateCttLabel, refreshCttTracking, saveStaffNote } from './actions';

export function StatusButton({ storeId, orderId, to, label, danger }: {
  storeId: string; orderId: string; to: string; label: string; danger?: boolean;
}) {
  const [state, action] = useActionState(changeStatus.bind(null, storeId, orderId, to), {});
  return (
    <ActionForm action={action} state={state} className="flex flex-col gap-1 max-sm:w-full">
      <SubmitButton variant={danger ? 'danger' : 'primary'}>{label}</SubmitButton>
      {state.error && <span role="alert" className="text-xs text-red-700">{state.error}</span>}
    </ActionForm>
  );
}

export function ShipmentForm({ storeId, orderId }: { storeId: string; orderId: string }) {
  const [state, action] = useActionState(addShipment.bind(null, storeId, orderId), {});
  return (
    <ActionForm action={action} state={state} reset className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField label="Transportadora" name="carrier" defaultValue="ctt" options={[
          { value: 'ctt', label: 'CTT' }, { value: 'dpd', label: 'DPD' }, { value: 'gls', label: 'GLS' },
          { value: 'pickup', label: 'Levantamento em loja / cacifo' }, { value: 'other', label: 'Outra' },
        ]} />
        <Field label="Serviço" name="service" placeholder="Expresso 24h" />
      </div>
      <Field label="N.º de seguimento" name="tracking_number" placeholder="RR123456789PT" />
      <FormMessage state={state} />
      <div><SubmitButton>Registar envio</SubmitButton></div>
    </ActionForm>
  );
}

export function CttLabelForm({ storeId, orderId, defaultWeightG, sandbox }: {
  storeId: string; orderId: string; defaultWeightG: number; sandbox: boolean;
}) {
  const [state, action] = useActionState(generateCttLabel.bind(null, storeId, orderId), {});
  return (
    <ActionForm action={action} state={state} className="mb-4 grid gap-3 rounded-xl border border-line bg-canvas p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold">Etiqueta automática CTT Expresso</p>
        {sandbox && <span className="rounded bg-amber-soft px-2 py-0.5 text-[11px] font-bold text-amber">Modo de teste</span>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField label="Serviço CTT" name="ctt_service" defaultValue="19h" options={[
          { value: '19h', label: 'CTT Expresso 24h (Para Amanhã 19h)' },
          { value: '48h', label: 'CTT Expresso 48h (Em 2 Dias)' },
          { value: 'internacional', label: 'CTT Expresso Internacional' },
        ]} />
        <Field label="Peso total (gramas)" name="weight_g" inputMode="numeric" defaultValue={String(defaultWeightG)} required />
      </div>
      <FormMessage state={state} />
      <div><SubmitButton>Gerar etiqueta CTT e marcar enviada</SubmitButton></div>
    </ActionForm>
  );
}

export function RefreshTrackingButton({ storeId, shipmentId }: { storeId: string; shipmentId: string }) {
  const [state, action] = useActionState(refreshCttTracking.bind(null, storeId, shipmentId), {});
  return (
    <ActionForm action={action} state={state} className="inline-flex items-center gap-2">
      <MiniSubmit>Atualizar seguimento</MiniSubmit>
      {state.error && <span className="text-xs text-red-700">{state.error}</span>}
    </ActionForm>
  );
}

export function StaffNoteForm({ storeId, orderId, note }: { storeId: string; orderId: string; note: string }) {
  const [state, action] = useActionState(saveStaffNote.bind(null, storeId, orderId), {});
  return (
    <ActionForm action={action} state={state} className="grid gap-3">
      <TextareaField label="Nota interna (só a equipa vê)" name="staff_note" defaultValue={note} rows={3} />
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton variant="secondary">Guardar nota</SubmitButton>
        {state.ok && <span className="text-sm text-emerald">{state.ok}</span>}
        {state.error && <span className="text-sm text-red-700">{state.error}</span>}
      </div>
    </ActionForm>
  );
}
