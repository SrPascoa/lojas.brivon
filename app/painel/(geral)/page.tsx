import Image from 'next/image';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { isPlatformAdmin, requireUser, ROLE_LABELS } from '@/lib/auth';
import { assetUrl } from '@/lib/supabase';
import { serverClient } from '@/lib/supabase-server';

type Membership = {
  role: string;
  stores: { id: string; name: string; slug: string; status: string; logo_path: string | null } | null;
};

export default async function PanelHome() {
  const user = await requireUser();
  const db = await serverClient();
  const { data } = await db
    .from('store_members')
    .select('role, stores!inner (id, name, slug, status, logo_path)')
    .eq('user_id', user.id)
    .is('deleted_at', null)
    .is('stores.deleted_at', null);
  const memberships = ((data ?? []) as unknown as Membership[]).filter((m) => m.stores);
  const admin = await isPlatformAdmin();

  // Atalhos: quem só tem uma loja vai direto para ela.
  if (memberships.length === 1 && !admin) redirect(`/painel/${memberships[0].stores!.id}`);
  if (memberships.length === 0 && admin) redirect('/developer');
  // Acabou de confirmar o registo: segue para a criação da loja.
  if (memberships.length === 0 && user.user_metadata?.pending_store) redirect('/painel/nova-loja');

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold sm:text-3xl">As minhas lojas</h1>
        {memberships.length > 0 && (
          <Link href="/painel/nova-loja" className="rounded-lg border border-line-strong bg-surface px-4 py-3 text-sm font-semibold md:py-2 hover:bg-elevated">
            Criar outra loja
          </Link>
        )}
      </div>
      {memberships.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-line bg-surface p-6">
          <p className="font-semibold">Ainda não tem nenhuma loja.</p>
          <p className="mt-1 text-sm text-muted">Crie a sua com 14 dias grátis, ou peça ao responsável da empresa que o convide para a equipa.</p>
          <Link href="/painel/nova-loja" className="mt-4 inline-flex h-10 items-center rounded-lg bg-gradient-to-r from-brivon-orange to-brivon-blue px-4 text-sm font-semibold text-white">
            Criar a minha loja
          </Link>
        </div>
      ) : (
        <ul className="mt-6 grid gap-3 sm:grid-cols-2">
          {memberships.map(({ role, stores: s }) => {
            const logo = assetUrl(s!.logo_path);
            return (
              <li key={s!.id}>
                <Link href={`/painel/${s!.id}`} className="flex items-center gap-4 rounded-card border border-line bg-surface p-4 hover:shadow-lift sm:p-5">
                  <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-ink font-display text-lg font-bold text-white">
                    {logo ? <Image src={logo} alt="" width={48} height={48} className="size-12 bg-white object-contain" /> : s!.name[0]}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-display text-lg font-semibold">{s!.name}</span>
                    <span className="mt-1 block text-sm text-muted">{ROLE_LABELS[role]} · {s!.status === 'active' ? 'Publicada' : s!.status === 'draft' ? 'Rascunho' : 'Suspensa'}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
