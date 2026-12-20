'use client';

import { useActionState } from 'react';
import { ActionForm, Field, SubmitButton } from '@/components/form-ui';
import { signUpCompany } from './actions';

export function SignUpCompanyForm() {
  const [state, action] = useActionState(signUpCompany, {});
  if (state.ok) {
    return (
      <div role="status" className="rounded-xl bg-emerald-soft p-4 text-sm text-emerald">
        <p className="font-semibold">Conta criada</p>
        <p className="mt-1">{state.ok}</p>
        {state.link && <a href={state.link} className="mt-3 inline-block font-semibold text-ink underline">Confirmar e criar a loja →</a>}
      </div>
    );
  }
  return (
    <ActionForm action={action} state={state} className="grid gap-4">
      <Field label="Nome da loja ou da empresa" name="store_name" required autoComplete="organization" placeholder="Ex.: Atelier Atlântico" />
      <Field label="E-mail profissional" name="email" type="email" required autoComplete="email" defaultValue={state.email} placeholder="nome@empresa.pt" />
      <Field label="Palavra-passe" name="password" type="password" required autoComplete="new-password" hint="Pelo menos 8 caracteres." />
      {state.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
      <SubmitButton>Começar a experiência grátis</SubmitButton>
      <p className="text-xs text-muted">Ao criar conta aceita os termos de serviço da Brivon e o tratamento dos seus dados para gerir a loja.</p>
    </ActionForm>
  );
}
