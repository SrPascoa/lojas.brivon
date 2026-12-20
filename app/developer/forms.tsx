'use client';

import { useActionState } from 'react';
import { ActionForm, Field, FormMessage, SelectField, SubmitButton } from '@/components/form-ui';
import { VERTICALS } from '@/lib/verticals';
import { createStore, generateInvoicesAction, updateStorePlan } from './actions';

type PlanOption = { value: string; label: string };

export function CreateStoreForm({ host, plans }: { host: string; plans: PlanOption[] }) {
  const [state, action] = useActionState(createStore, {});
  return (
    <ActionForm action={action} state={state} reset className="grid gap-4 sm:grid-cols-2">
      <Field label="Nome da empresa / loja" name="name" required />
      <Field label="Link" name="slug" required prefix={`${host}/`} hint="Ex.: AgroPascoa" />
      <SelectField label="Ramo de atividade" name="vertical" defaultValue="" required
        hint="Define a aparência, as categorias iniciais e os textos. A empresa pode mudar tudo depois."
        options={[{ value: '', label: 'Escolha o ramo…' }, ...Object.entries(VERTICALS).map(([value, v]) => ({ value, label: v.label }))]} />
      <SelectField label="Plano Brivon" name="plan_code" defaultValue="crescimento" options={plans} />
      <SelectField label="Cobrança" name="billing_status" defaultValue="trial" options={[
        { value: 'trial', label: '14 dias grátis e depois subscrição Stripe (como no registo)' },
        { value: 'active', label: 'Acordo direto: ativa já, faturação manual da Brivon' },
        { value: 'internal', label: 'Loja interna (demonstração ou teste, sem faturação)' },
      ]} />
      <div className="sm:col-span-2">
        <Field label="E-mail do CEO (owner)" name="owner_email" type="email" required
          hint="Recebe um convite para definir a palavra-passe e entrar no painel." />
      </div>
      <div className="sm:col-span-2"><FormMessage state={state} /></div>
      <div><SubmitButton>Criar loja e convidar</SubmitButton></div>
    </ActionForm>
  );
}

export function StorePlanForm({ storeId, plans, planCode, billingStatus, customMonthly }: {
  storeId: string; plans: PlanOption[]; planCode: string; billingStatus: string; customMonthly: string;
}) {
  const [state, action] = useActionState(updateStorePlan.bind(null, storeId), {});
  return (
    <ActionForm action={action} state={state} className="grid gap-3 sm:grid-cols-4 sm:items-end">
      <SelectField label="Plano" name="plan_code" defaultValue={planCode} options={plans} />
      <SelectField label="Faturação" name="billing_status" defaultValue={billingStatus} options={[
        { value: 'trial', label: 'Período experimental' },
        { value: 'active', label: 'Ativa' },
        { value: 'past_due', label: 'Em atraso' },
        { value: 'cancelled', label: 'Cancelada' },
      ]} />
      <Field label="Mensalidade neg. (€)" name="custom_monthly" inputMode="decimal" defaultValue={customMonthly} placeholder="Padrão" />
      <div><SubmitButton variant="secondary">Guardar plano</SubmitButton></div>
      {(state.ok || state.error) && <div className="sm:col-span-4"><FormMessage state={state} /></div>}
    </ActionForm>
  );
}

export function GenerateInvoicesForm({ defaultMonth }: { defaultMonth: string }) {
  const [state, action] = useActionState(generateInvoicesAction, {});
  return (
    <ActionForm action={action} state={state} className="flex flex-wrap items-end gap-3">
      <div className="w-full sm:w-44">
        <Field label="Mês de referência" name="month" defaultValue={defaultMonth} placeholder="2026-12" required />
      </div>
      <SubmitButton variant="secondary">Emitir faturação do mês</SubmitButton>
      <div className="basis-full"><FormMessage state={state} /></div>
    </ActionForm>
  );
}
