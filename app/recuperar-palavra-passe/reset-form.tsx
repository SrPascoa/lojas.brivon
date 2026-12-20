'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { AnimatedForm } from '@/components/ui/modern-animated-sign-in';
import { requestPasswordReset } from '../entrar/actions';

export function ResetForm() {
  const [state, action] = useActionState(requestPasswordReset, {});
  return (
    <AnimatedForm
      action={action}
      message={state}
      submitButton="Enviar link"
      fields={[{ name: 'email', label: 'E-mail', type: 'email', required: true, autoComplete: 'email', placeholder: 'nome@empresa.pt' }]}
      footer={<Link href="/entrar" className="text-cobalt hover:underline">Voltar ao login</Link>}
    />
  );
}
