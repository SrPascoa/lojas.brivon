'use client';

import { useActionState } from 'react';
import { ActionForm, CheckboxField, Field, FormMessage, SubmitButton } from '@/components/form-ui';
import type { Feature, Plan } from '@/lib/plans';
import { updatePlanAction } from '../actions';

export function PlanForm({ plan, monthly, features }: { plan: Plan; monthly: string; features: { id: Feature; label: string; hint: string }[] }) {
  const [state, action] = useActionState(updatePlanAction.bind(null, plan.code), {});
  return (
    <ActionForm action={action} state={state} className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Nome" name="name" defaultValue={plan.name} required />
        <Field label="Mensalidade sem IVA (€)" name="monthly" inputMode="decimal" defaultValue={monthly} required />
        <Field label="Máximo de produtos" name="max_products" inputMode="numeric" defaultValue={plan.max_products?.toString() ?? ''} placeholder="Ilimitado" />
        <Field label="Máximo de membros" name="max_members" inputMode="numeric" defaultValue={plan.max_members?.toString() ?? ''} placeholder="Ilimitado" />
      </div>
      <Field label="Frase na página de preços" name="tagline" defaultValue={plan.tagline ?? ''} />
      <fieldset>
        <legend className="mb-3 text-[13px] font-medium text-slate-700">Funcionalidades incluídas</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {features.map((f) => <CheckboxField key={f.id} name={f.id} label={f.label} hint={f.hint} defaultChecked={plan.features.includes(f.id)} />)}
        </div>
      </fieldset>
      <FormMessage state={state} />
      <div><SubmitButton>Guardar {plan.name}</SubmitButton></div>
    </ActionForm>
  );
}
