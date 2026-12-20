import { CheckCircle2, KeyRound, Mail } from 'lucide-react';
import { requireCustomer } from '@/lib/customer-auth';
import { NewPasswordForm, ProfileForm } from '../../forms';
import { PageTitle, Panel } from '../../ui';

export default async function PersonalDataPage({ params, searchParams }: {
  params: Promise<{ store: string }>; searchParams: Promise<{ ok?: string }>;
}) {
  const me = await requireCustomer((await params).store, '/conta/dados');
  const { ok } = await searchParams;
  const providers = new Set((me.user.identities ?? []).map((i) => i.provider));
  const hasPassword = providers.has('email');

  return (
    <>
      <PageTitle title="Dados e segurança" />
      {ok === 'palavra-passe' && (
        <p role="status" className="mb-6 flex items-center gap-2 rounded-lg bg-emerald-soft px-4 py-3 text-sm text-emerald">
          <CheckCircle2 className="size-4" aria-hidden /> Palavra-passe guardada.
        </p>
      )}
      <div className="grid gap-6 xl:grid-cols-2">
        {me.customer && (
          <Panel title="Dados pessoais" className="xl:col-span-2">
            <p className="-mt-2 mb-4 text-sm text-muted">Usados para preencher o checkout. O NIF aparece nas faturas.</p>
            <ProfileForm slug={me.store.slug} customer={me.customer} />
          </Panel>
        )}

        <Panel title="Início de sessão">
          <ul className="space-y-3 text-sm">
            <li className="flex items-center gap-3">
              <Mail className="size-5 text-muted" aria-hidden />
              <span className="flex-1"><span className="block font-semibold">E-mail</span><span className="text-muted">{me.user.email}</span></span>
            </li>
            <li className="flex items-center gap-3">
              <span className="flex size-5 items-center justify-center text-sm font-bold text-[#4285F4]" aria-hidden>G</span>
              <span className="flex-1 font-semibold">Google</span>
              <span className={providers.has('google') ? 'text-emerald' : 'text-muted'}>{providers.has('google') ? 'Ligado' : 'Não ligado'}</span>
            </li>
            <li className="flex items-center gap-3">
              <KeyRound className="size-5 text-muted" aria-hidden />
              <span className="flex-1 font-semibold">Palavra-passe</span>
              <span className={hasPassword ? 'text-emerald' : 'text-muted'}>{hasPassword ? 'Definida' : 'Não definida'}</span>
            </li>
          </ul>
          <p className="mt-4 text-xs text-muted">
            Para mudar o e-mail da conta, contacte {me.store.email ?? 'a loja'}. Se entrar com o Google com o mesmo e-mail, a conta é a mesma.
          </p>
        </Panel>

        <Panel title={hasPassword ? 'Mudar palavra-passe' : 'Definir palavra-passe'}>
          {!hasPassword && <p className="-mt-2 mb-4 text-sm text-muted">Para poder entrar também com e-mail e palavra-passe.</p>}
          <NewPasswordForm slug={me.store.slug} />
        </Panel>
      </div>
    </>
  );
}
