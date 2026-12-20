import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AuthCard } from '@/components/auth-card';
import { getUser } from '@/lib/auth';
import { TRIAL_DAYS } from '@/lib/plans';
import { SignUpCompanyForm } from './form';

export const metadata: Metadata = { title: 'Criar loja · Lojas Brivon', description: `Crie a loja online da sua empresa: ${TRIAL_DAYS} dias grátis, sem cartão.` };

export default async function CreateStorePage() {
  // Já tem conta (ex.: owner de outra loja): cria a loja diretamente no painel.
  if (await getUser()) redirect('/painel/nova-loja');

  return (
    <AuthCard title="Crie a sua loja" subtitle={`${TRIAL_DAYS} dias grátis para experimentar a loja. Pode escolher o plano mais tarde, sem cartão no registo.`}>
      <SignUpCompanyForm />
      <p className="text-center text-sm text-muted">
        Já tem conta? <Link href="/entrar?next=/painel/nova-loja" className="font-semibold text-brivon-blue hover:underline">Entrar</Link>
        {' · '}<Link href="/planos" className="font-semibold text-brivon-blue hover:underline">Comparar planos</Link>
      </p>
    </AuthCard>
  );
}
