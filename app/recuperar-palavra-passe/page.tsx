import type { Metadata } from 'next';
import { AuthCard } from '@/components/auth-card';
import { ResetForm } from './reset-form';

export const metadata: Metadata = { title: 'Recuperar palavra-passe · Lojas Brivon', robots: { index: false } };

export default function ResetPasswordPage() {
  return (
    <AuthCard title="Recuperar palavra-passe" subtitle="Enviamos um link para o seu e-mail.">
      <ResetForm />
    </AuthCard>
  );
}
