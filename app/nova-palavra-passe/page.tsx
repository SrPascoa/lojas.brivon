import type { Metadata } from 'next';
import { AuthCard } from '@/components/auth-card';
import { requireUser } from '@/lib/auth';
import { NewPasswordForm } from './new-password-form';

export const metadata: Metadata = { title: 'Definir palavra-passe · Lojas Brivon', robots: { index: false } };

// Destino dos links de convite e de recuperação (a sessão vem de /auth/confirm).
export default async function NewPasswordPage() {
  const user = await requireUser('/nova-palavra-passe');
  return (
    <AuthCard title="Definir palavra-passe" subtitle={user.email}>
      <NewPasswordForm />
    </AuthCard>
  );
}
