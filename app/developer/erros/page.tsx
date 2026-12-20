import { MiniSubmit } from '@/components/form-ui';
import { Badge, EmptyState, PageHeader, Tabs } from '@/components/painel/ui';
import { requireConsole } from '@/lib/console';
import { formatDateTime, timeAgo } from '@/lib/painel';
import { resolveErrorsAction } from '../actions';

const SOURCE: Record<string, string> = { server: 'Servidor', client: 'Browser', cron: 'Tarefa agendada', webhook: 'Webhook' };
const LIMIT = 500;

type Log = {
  id: string; level: string; source: string; route: string | null; message: string; stack: string | null;
  context: Record<string, unknown> | null; created_at: string;
};

export default async function ErrorsPage({ searchParams }: { searchParams: Promise<{ ver?: string }> }) {
  const resolved = (await searchParams).ver === 'resolvidos';
  const { db } = await requireConsole();
  const query = db.from('error_logs').select('id, level, source, route, message, stack, context, created_at').is('deleted_at', null)
    .order('created_at', { ascending: false }).limit(LIMIT);
  const { data, error } = await (resolved ? query.not('resolved_at', 'is', null) : query.is('resolved_at', null));
  if (error) throw new Error(error.message);

  // O mesmo erro na mesma rota conta como um só, com as ocorrências somadas.
  const groups = new Map<string, Log[]>();
  for (const e of data as Log[]) {
    const key = JSON.stringify([e.source, e.route, e.message]);
    const list = groups.get(key);
    if (list) list.push(e);
    else groups.set(key, [e]);
  }

  return (
    <>
      <PageHeader title="Erros" subtitle={`Falhas no servidor, webhooks e tarefas agendadas.${process.env.SENTRY_DSN ? ' Seguem também para o Sentry.' : ''}`} />
      <Tabs items={[
        { href: '/developer/erros', label: 'Por resolver', active: !resolved },
        { href: '/developer/erros?ver=resolvidos', label: 'Resolvidos', active: resolved },
      ]} />
      {data.length === LIMIT && <p className="mb-4 text-sm text-amber">A mostrar as {LIMIT} ocorrências mais recentes.</p>}
      {groups.size === 0 ? <EmptyState title={resolved ? 'Ainda não há erros resolvidos' : 'Sem erros por resolver'} /> : (
        <ul className="space-y-3">
          {[...groups.values()].map((list) => {
            const last = list[0];
            const context = Object.keys(last.context ?? {}).length > 0 ? JSON.stringify(last.context, null, 2) : null;
            return (
              <li key={last.id} className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 basis-72">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                      <Badge>{SOURCE[last.source] ?? last.source}</Badge>
                      {last.level === 'fatal' && <Badge tone="bg-red-50 text-red-700">Fatal</Badge>}
                      <span className="font-mono break-all">{last.route ?? 'sem rota'}</span>
                    </div>
                    <p className="mt-2 font-medium [overflow-wrap:anywhere]">{last.message}</p>
                    <p className="mt-1 text-xs text-muted">
                      {list.length === 1 ? `${timeAgo(last.created_at)} · ${formatDateTime(last.created_at)}`
                        : `${list.length} vezes · última ${timeAgo(last.created_at)} · primeira a ${formatDateTime(list[list.length - 1].created_at)}`}
                    </p>
                  </div>
                  {!resolved && <form action={resolveErrorsAction.bind(null, list.map((e) => e.id))}><MiniSubmit>Marcar resolvido</MiniSubmit></form>}
                </div>
                {(last.stack || context) && (
                  <details className="mt-3">
                    <summary className="cursor-pointer py-2.5 text-xs font-semibold text-brivon-blue md:py-0">Detalhe técnico</summary>
                    <pre className="mt-2 max-h-80 overflow-auto rounded-xl bg-ink p-4 text-xs leading-relaxed text-slate-100">{[context, last.stack].filter(Boolean).join('\n\n')}</pre>
                  </details>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
