import { MiniSubmit } from '@/components/form-ui';
import { Badge, Card, EmptyState, PageHeader } from '@/components/painel/ui';
import { requireConsole } from '@/lib/console';
import { formatDate, formatDateTime } from '@/lib/painel';
import { listPlans } from '@/lib/plans';
import { updateAnnouncementAction } from '../actions';
import { MigrationNotice } from '../ui';
import { AnnouncementForm } from './forms';

const SEVERITY: Record<string, { label: string; tone: string }> = {
  info: { label: 'Informação', tone: 'bg-sky-50 text-sky-700' },
  warning: { label: 'Atenção', tone: 'bg-amber-soft text-amber' },
  critical: { label: 'Crítico', tone: 'bg-red-50 text-red-700' },
};

export default async function AnnouncementsPage() {
  const { db } = await requireConsole();
  const [{ data, error }, plans] = await Promise.all([
    db.from('platform_announcements').select('id, title, body, severity, plan_code, published, expires_at, created_at')
      .is('deleted_at', null).order('created_at', { ascending: false }).limit(100),
    listPlans(),
  ]);
  const planName = new Map(plans.map((p) => [p.code, p.name]));
  return (
    <>
      <PageHeader title="Avisos às empresas" subtitle="Aparecem no topo do painel de cada loja, para toda a equipa." />
      {error ? <MigrationNotice what="Os avisos ainda não estão disponíveis." /> : (
        <>
          <Card title="Novo aviso" className="mb-5">
            <AnnouncementForm plans={plans.map((p) => ({ value: p.code, label: `Só plano ${p.name}` }))} />
          </Card>
          {data.length === 0 ? <EmptyState title="Ainda não há avisos" /> : (
            <Card title="Avisos criados">
              <ul className="-my-4 divide-y divide-elevated">
                {data.map((a) => {
                  const expired = Boolean(a.expires_at && new Date(a.expires_at) < new Date());
                  return (
                    <li key={a.id} className="flex flex-wrap items-start justify-between gap-3 py-4">
                      <div className="min-w-0 flex-1 basis-72">
                        <p className="font-semibold">{a.title}</p>
                        <p className="mt-0.5 text-sm whitespace-pre-line text-slate-700">{a.body}</p>
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
                          <Badge tone={SEVERITY[a.severity].tone}>{SEVERITY[a.severity].label}</Badge>
                          <Badge tone={a.published && !expired ? 'bg-emerald-soft text-emerald' : undefined}>{expired ? 'Terminado' : a.published ? 'Publicado' : 'Rascunho'}</Badge>
                          <span>
                            {a.plan_code ? `Plano ${planName.get(a.plan_code) ?? a.plan_code}` : 'Todas as empresas'} · criado a {formatDateTime(a.created_at)}
                            {a.expires_at && ` · até ${formatDate(a.expires_at)}`}
                          </span>
                        </div>
                      </div>
                      <div className="flex gap-2">
                        {!expired && (
                          <form action={updateAnnouncementAction.bind(null, a.id, a.published ? 'unpublish' : 'publish')}>
                            <MiniSubmit>{a.published ? 'Retirar' : 'Publicar'}</MiniSubmit>
                          </form>
                        )}
                        <form action={updateAnnouncementAction.bind(null, a.id, 'delete')}><MiniSubmit variant="danger">Apagar</MiniSubmit></form>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}
        </>
      )}
    </>
  );
}
