'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { AnimatedForm } from '@/components/ui/modern-animated-sign-in';
import { signIn } from './actions';

export function LoginForm({ next, linkError }: { next: string; linkError: boolean }) {
  const [state, action] = useActionState(signIn, linkError ? { error: 'O link é inválido ou expirou. Peça um novo.' } : {});
  return (
    <AnimatedForm
      action={action}
      hidden={{ next }}
      message={state}
      submitButton="Entrar"
      fields={[
        { name: 'email', label: 'E-mail', type: 'email', required: true, autoComplete: 'email', placeholder: 'nome@empresa.pt' },
        { name: 'password', label: 'Palavra-passe', type: 'password', required: true, autoComplete: 'current-password', placeholder: 'A sua palavra-passe' },
      ]}
      footer={<Link href="/recuperar-palavra-passe" className="text-cobalt hover:underline">Esqueceu-se da palavra-passe?</Link>}
    />
  );
}
