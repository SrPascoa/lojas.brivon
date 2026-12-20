import Link from 'next/link';
import { HBars } from '@/components/painel/charts';
import { Badge, Card, LinkButton, PageHeader } from '@/components/painel/ui';
import { businessMetrics, listCompanies, METHOD, requireConsole, STATE } from '@/lib/console';
import { formatPrice } from '@/lib/format';
import { formatDate } from '@/lib/painel';
import { Kpi, MigrationNotice } from './ui';

const monthName = (key: string) => new Intl.DateTimeFormat('pt-PT', { month: 'long', timeZone: 'UTC' }).format(new Date(`${key}-01`));
const inDays = (n: number) => (n === 0 ? 'hoje' : n === 1 ? 'amanhã' : `${n} dias`);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export default async function ConsoleDashboard() {
  const { db } = await requireConsole();
  const count = { count: 'exact', head: true } as const;
  const now = new Date().toISOString();
  const [{ companies: all, statsReady }, proofs, waiting, errors, overdue] = await Promise.all([
    listCompanies(),
    db.from('platform_transfers').select('id', count).eq('status', 'pending').not('proof_path', 'is', null).is('deleted_at', null),
    db.from('platform_transfers').select('id', count).eq('status', 'pending').is('proof_path', null).is('deleted_at', null),
    db.from('error_logs').select('id', count).is('resolved_at', null).is('deleted_at', null),
    db.from('platform_invoices').select('id', count).eq('status', 'issued').lt('due_at', now).is('deleted_at', null),
  ]);
  const m = businessMetrics(all);
  const stateCount = (s: keyof typeof STATE) => m.byState.find((x) => x.state === s)!.count;

  const todo = [
    { n: proofs.count ?? 0, one: 'transferência com comprovativo por confirmar', many: 'transferências com comprovativo por confirmar', href: '/developer/transferencias' },
    { n: stateCount('past_due'), one: 'empresa com pagamento em atraso', many: 'empresas com pagamento em atraso', href: '/developer/subscricoes?estado=past_due' },
    { n: overdue.count ?? 0, one: 'fatura da Brivon vencida', many: 'faturas da Brivon vencidas', href: '/developer/faturacao' },
    { n: errors.count ?? 0, one: 'erro por resolver', many: 'erros por resolver', href: '/developer/erros' },
    { n: waiting.count ?? 0, one: 'pedido de transferência à espera de pagamento', many: 'pedidos de transferência à espera de pagamento', href: '/developer/transferencias' },
  ].filter((t) => t.n > 0);

  return (
    <>
      <PageHeader title="Dashboard"
        subtitle={m.internal > 0
          ? `${plural(m.internal, 'loja interna (demonstração ou teste) fica', 'lojas internas (demonstração ou teste) ficam')} fora destes números.`
          : 'Todas as empresas da plataforma.'}
        actions={<LinkButton href="/developer/empresas/nova" variant="brand">Nova empresa</LinkButton>} />
      {!statsReady && <MigrationNotice what="As vendas por empresa ainda não aparecem." />}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Kpi label="Receita mensal (MRR)" value={formatPrice(m.mrr)} hint="estimada, a preços de tabela, sem IVA" />
        <Kpi label="Empresas pagantes" value={m.paying.length} hint={`de ${m.companies.length} · ${plural(m.newThisMonth, 'nova', 'novas')} este mês`} />
        <Kpi label="Em experiência" value={stateCount('trial')} hint={plural(m.endingTrials.length, 'termina em 14 dias', 'terminam em 14 dias')} />
        <Kpi label="Conversão" value={m.conversion == null ? '—' : `${Math.round(m.conversion * 100)}%`} hint="pagam hoje, das que já acabaram a experiência" />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <Card title="Para tratar">
          {todo.length === 0 ? <p className="text-sm text-emerald">Está tudo em dia.</p> : (
            <ul className="-my-2.5 divide-y divide-elevated text-sm">
              {todo.map((t) => (
                <li key={t.one}>
                  <Link href={t.href} className="flex min-h-11 items-center justify-between gap-3 py-2.5 hover:text-brivon-blue">
                    {plural(t.n, t.one, t.many)}<span aria-hidden>→</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Receita por forma de pagamento">
          <ul className="space-y-3 text-sm">
            {m.byMethod.map((x) => (
              <li key={x.method} className="flex items-baseline justify-between gap-3">
                <span>{METHOD[x.method]} <span className="text-xs text-muted">({x.count})</span></span>
                <span className="tnum font-semibold">{formatPrice(x.cents)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-muted">O ano pago por transferência conta 10/12 da mensalidade. O dinheiro já cobrado pela Stripe vê-se no painel da Stripe.</p>
        </Card>

        <Card title="Estado das empresas">
          <ul className="space-y-2.5 text-sm">
            {m.byState.map((x) => (
              <li key={x.state}>
                <Link href={`/developer/subscricoes?estado=${x.state}`} className="flex items-center justify-between gap-3 hover:underline">
                  {STATE[x.state].label}<span className="tnum font-semibold">{x.count}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Card title="Experiências a terminar" action={<span className="text-xs text-muted">próximos 14 dias, sem plano escolhido</span>}>
          {m.endingTrials.length === 0 ? <p className="text-sm text-muted">Nenhuma.</p> : (
            <ul className="-my-2.5 divide-y divide-elevated text-sm">
              {m.endingTrials.slice(0, 8).map(({ company: c, days }) => (
                <li key={c.id} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="min-w-0">
                    <Link href={`/developer/empresas/${c.id}`} className="font-semibold hover:underline">{c.name}</Link>
                    <span className="block truncate text-xs text-muted">{c.stats?.owner_email ?? c.email ?? '—'} · {c.planName}</span>
                  </span>
                  <Badge tone={days <= 3 ? 'bg-amber-soft text-amber' : undefined}>{inDays(days)}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Renovações anuais" action={<span className="text-xs text-muted">próximos 60 dias</span>}>
          {m.renewals.length === 0 ? <p className="text-sm text-muted">Nenhuma.</p> : (
            <ul className="-my-2.5 divide-y divide-elevated text-sm">
              {m.renewals.slice(0, 8).map(({ company: c, days }) => (
                <li key={c.id} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="min-w-0">
                    <Link href={`/developer/empresas/${c.id}`} className="font-semibold hover:underline">{c.name}</Link>
                    <span className="block text-xs text-muted">{c.planName} · pago até {formatDate(c.next_at)}</span>
                  </span>
                  <Badge tone={days <= 15 ? 'bg-amber-soft text-amber' : undefined}>{inDays(days)}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Registos por mês" action={<span className="text-xs text-muted">últimos 6 meses</span>}>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted">
              <tr><th className="pb-2 font-medium">Mês</th><th className="pb-2 text-right font-medium">Registos</th><th className="pb-2 text-right font-medium">Pagam hoje</th></tr>
            </thead>
            <tbody className="divide-y divide-elevated">
              {m.cohorts.map((c) => (
                <tr key={c.month}>
                  <td className="py-2 first-letter:uppercase">{monthName(c.month)}</td>
                  <td className="tnum py-2 text-right font-semibold">{c.signups}</td>
                  <td className="tnum py-2 text-right">{c.paying}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card title="Vendas das lojas" action={<span className="text-xs text-muted">últimos 30 dias · {formatPrice(m.sales30d)}</span>}>
          {m.sales30d === 0 ? <p className="text-sm text-muted">{statsReady ? 'Ainda não há vendas nas lojas das empresas.' : 'Sem dados.'}</p> : (
            <HBars rows={m.companies.filter((c) => c.stats?.sales_30d_cents)
              .sort((a, b) => b.stats!.sales_30d_cents - a.stats!.sales_30d_cents)
              .slice(0, 6).map((c) => ({ label: c.name, value: c.stats!.sales_30d_cents }))} />
          )}
        </Card>
      </div>
    </>
  );
}
