'use client';

import { useActionState } from 'react';
import { ActionForm, CheckboxField, Field, FormMessage, SelectField, SubmitButton, TextareaField } from '@/components/form-ui';
import { createAnnouncementAction } from '../actions';

export function AnnouncementForm({ plans }: { plans: { value: string; label: string }[] }) {
  const [state, action] = useActionState(createAnnouncementAction, {});
  return (
    <ActionForm action={action} state={state} reset className="grid gap-4 sm:grid-cols-3">
      <div className="sm:col-span-3"><Field label="Título" name="title" required placeholder="Ex.: Manutenção no domingo, das 3h às 4h" /></div>
      <div className="sm:col-span-3"><TextareaField label="Texto" name="body" rows={3} /></div>
      <SelectField label="Tipo" name="severity" defaultValue="info" options={[
        { value: 'info', label: 'Informação' },
        { value: 'warning', label: 'Atenção' },
        { value: 'critical', label: 'Crítico (não se pode fechar)' },
      ]} />
      <SelectField label="Para quem" name="plan_code" defaultValue="" options={[{ value: '', label: 'Todas as empresas' }, ...plans]} />
      <Field label="Mostrar até (opcional)" name="expires_on" type="date" />
      <div className="sm:col-span-3"><CheckboxField name="published" label="Publicar já" hint="Sem isto, fica em rascunho." defaultChecked /></div>
      <div className="sm:col-span-3"><FormMessage state={state} /></div>
      <div><SubmitButton>Guardar aviso</SubmitButton></div>
    </ActionForm>
  );
}
