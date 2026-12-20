import type { Metadata } from 'next';
import { platformHost, requireUser } from '@/lib/auth';
import { TRIAL_DAYS } from '@/lib/plans';
import { slugify, VERTICALS } from '@/lib/verticals';
import { NewStoreForm } from './form';

export const metadata: Metadata = { title: 'Nova loja · Brivon', robots: { index: false } };

export default async function NewStorePage() {
  const user = await requireUser('/painel/nova-loja');
  const pending = (user.user_metadata?.pending_store ?? null) as { name?: string } | null;
  const name = pending?.name ?? '';

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-3xl font-semibold">Criar a sua loja</h1>
      <p className="mt-2 text-muted">
        Fica com {TRIAL_DAYS} dias grátis com todas as funcionalidades. A loja começa em rascunho: publique-a quando estiver pronta.
        Antes de a experiência terminar, escolhe o plano em Plano e faturação.
      </p>
      <div className="mt-6 rounded-2xl border border-line bg-surface p-6">
        <NewStoreForm
          host={platformHost()}
          defaultName={name}
          defaultSlug={name ? slugify(name).slice(0, 63) : ''}
          verticals={Object.entries(VERTICALS).map(([value, v]) => ({ value, label: v.label }))}
        />
      </div>
    </div>
  );
}
