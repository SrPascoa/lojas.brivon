import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AuthCard } from '@/components/auth-card';
import { getUser, safeNext } from '@/lib/auth';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Entrar · Lojas Brivon', robots: { index: false } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; erro?: string }> }) {
  const { next, erro } = await searchParams;
  const target = safeNext(next);
  if (await getUser()) redirect(target);

  return (
    <AuthCard title="Área de empresas" subtitle="Entre para gerir a sua loja.">
      <LoginForm next={target} linkError={erro === 'link'} />
    </AuthCard>
  );
}
