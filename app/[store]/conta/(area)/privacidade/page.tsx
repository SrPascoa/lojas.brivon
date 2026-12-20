import { Download, Mail, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { requireCustomer } from '@/lib/customer-auth';
import { setNewsletter } from '../../actions';
import { EraseForm } from '../../forms';
import { PageTitle, Panel, date } from '../../ui';

export default async function PrivacyPage({ params }: { params: Promise<{ store: string }> }) {
  const me = await requireCustomer((await params).store, '/conta/privacidade');
  const { store, base } = me;
  const { data: consent } = await me.db.from('consents').select('granted, created_at')
    .eq('store_id', store.id).eq('user_id', me.user.id).eq('type', 'newsletter')
    .order('created_at', { ascending: false }).limit(1).maybeSingle();
  const subscribed = Boolean(consent?.granted);

  return (
    <>
      <PageTitle title="Privacidade" text="Controle as comunicações que recebe e os seus dados pessoais (RGPD)." />
      <div className="space-y-6">
        <Panel title="Comunicações">
          <div className="flex flex-wrap items-center gap-4">
            <Mail className="size-5 text-muted" aria-hidden />
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-semibold">Novidades e promoções por e-mail</p>
              <p className="text-muted">
                {subscribed ? 'Subscrito' : 'Não subscrito'}{consent && ` desde ${date.format(new Date(consent.created_at))}`}.
                {' '}Os e-mails sobre as suas encomendas são sempre enviados.
              </p>
            </div>
            <form action={setNewsletter.bind(null, store.slug, !subscribed)}>
              <button className={subscribed
                ? 'h-10 rounded-lg border border-line-strong px-4 text-sm font-semibold hover:bg-elevated'
                : 'h-10 rounded-lg bg-ink px-4 text-sm font-semibold text-white hover:brightness-125'}>
                {subscribed ? 'Cancelar subscrição' : 'Subscrever'}
              </button>
            </form>
          </div>
        </Panel>

        <Panel title="Os seus dados">
          <div className="flex flex-wrap items-center gap-4 text-sm">
            <Download className="size-5 text-muted" aria-hidden />
            <p className="min-w-0 flex-1 text-muted">Descarregue uma cópia de tudo o que {store.name} guarda sobre si: dados pessoais, moradas, encomendas, avaliações e consentimentos.</p>
            <a href={`${base}/conta/exportar`} download className="h-10 rounded-lg border border-line-strong px-4 py-2.5 font-semibold hover:bg-elevated">
              Descarregar (JSON)
            </a>
          </div>
          <p className="mt-4 text-xs text-muted">Saiba mais na <Link href={`${base}/privacidade`} className="underline">Política de Privacidade</Link>.</p>
        </Panel>

        <Panel title="Apagar os meus dados" className="border-red-200">
          <div className="flex gap-4 text-sm">
            <Trash2 className="size-5 shrink-0 text-red-700" aria-hidden />
            <div className="space-y-2 text-muted">
              <p>Apaga o seu nome, contactos, NIF, moradas e lista de desejos nesta loja, e termina a sessão. <strong className="text-ink">Não pode ser desfeito.</strong></p>
              <p>As encomendas e faturas são guardadas durante o prazo legal (obrigação fiscal), mas deixam de aparecer numa conta.
                Só é possível com todas as encomendas entregues ou canceladas.</p>
            </div>
          </div>
          <div className="mt-5"><EraseForm slug={store.slug} /></div>
        </Panel>
      </div>
    </>
  );
}
