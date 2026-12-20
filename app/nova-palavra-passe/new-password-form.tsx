'use client';

import { useActionState } from 'react';
import { AnimatedForm } from '@/components/ui/modern-animated-sign-in';
import { setNewPassword } from '../entrar/actions';

export function NewPasswordForm() {
  const [state, action] = useActionState(setNewPassword, {});
  return (
    <AnimatedForm
      action={action}
      message={state}
      submitButton="Guardar e entrar"
      fields={[
        { name: 'password', label: 'Nova palavra-passe', type: 'password', required: true, minLength: 8, autoComplete: 'new-password', placeholder: 'Mínimo 8 caracteres' },
        { name: 'confirm', label: 'Repetir palavra-passe', type: 'password', required: true, matches: 'password', autoComplete: 'new-password' },
      ]}
    />
  );
}
