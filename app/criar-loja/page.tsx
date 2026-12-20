import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AuthCard } from '@/components/auth-card';
import { getUser } from '@/lib/auth';
import { TRIAL_DAYS } from '@/lib/plans';
import { SignUpCompanyForm } from './form';

export const metadata: Metadata = { title: 'Criar loja · Lojas Brivon', description: `Crie a loja online da sua empresa: ${TRIAL_DAYS} dias grátis, sem cartão.` };

// O plano não se escolhe aqui: a experiência tem todas as funcionalidades e o plano escolhe-se no painel.
export default async function CreateStorePage() {
  // Já tem conta (ex.: owner de outra loja): cria a loja diretamente no painel.
  if (await getUser()) redirect('/painel/nova-loja');

  return (
    <AuthCard title="Crie a sua loja" subtitle={`${TRIAL_DAYS} dias grátis com todas as funcionalidades. Sem cartão, sem compromisso.`}>
      <SignUpCompanyForm />
      <p className="text-center text-sm text-muted">
        Já tem conta? <Link href="/entrar?next=/painel/nova-loja" className="font-semibold text-brivon-blue hover:underline">Entrar</Link>
        {' · '}<Link href="/planos" className="font-semibold text-brivon-blue hover:underline">Ver planos</Link>
      </p>
    </AuthCard>
  );
}
