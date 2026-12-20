'use client';

import { useActionState } from 'react';
import { ActionForm, Field, FormMessage, SelectField, SubmitButton } from '@/components/form-ui';
import { createOwnStore } from './actions';

type Option = { value: string; label: string };

export function NewStoreForm({ host, defaultName, defaultSlug, verticals }: {
  host: string; defaultName: string; defaultSlug: string; verticals: Option[];
}) {
  const [state, action] = useActionState(createOwnStore, {});
  return (
    <ActionForm action={action} state={state} className="grid gap-4">
      <Field label="Nome da loja" name="name" required defaultValue={defaultName} />
      <Field label="Link da loja" name="slug" required prefix={`${host}/`} defaultValue={defaultSlug}
        hint="Letras, números e hífens. Pode ligar um domínio próprio (incluído nos planos Crescimento e Profissional)." />
      <SelectField label="Ramo de atividade" name="vertical" defaultValue="" required
        hint="Define a aparência e as categorias iniciais."
        options={[{ value: '', label: 'Escolha o ramo…' }, ...verticals]} />
      <FormMessage state={state} />
      <div><SubmitButton>Criar loja</SubmitButton></div>
    </ActionForm>
  );
}
