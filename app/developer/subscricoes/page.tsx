import Link from 'next/link';
import { EmptyState, PageHeader, table, Tabs } from '@/components/painel/ui';
import { businessMetrics, listCompanies, METHOD, STATE, type Company, type StoreState } from '@/lib/console';
import { formatPrice } from '@/lib/format';
import { formatDate } from '@/lib/painel';
import { Kpi, StateBadge } from '../ui';

// Planos contratados: que plano tem cada empresa, como paga, quanto vale por mês e o que acontece a seguir.

const ORDER: StoreState[] = ['past_due', 'grace', 'paying', 'trial', 'trial_ended', 'cancelled'];

function nextLabel(c: Company): string {
  if (!c.next_at) return c.method === 'direct' ? 'Fatura manual mensal' : '—';
  const date = formatDate(c.next_at);
  if (c.state === 'trial') return `Experiência até ${date}`;
  if (c.state === 'grace') return `Cortesia até ${date}`;
  if (c.method === 'transfer') return `Pago até ${date}`;
  return c.sub?.cancel_at_period_end ? `Cancela a ${date}` : `Próxima cobrança a ${date}`;
}

export default async function SubscriptionsPage({ searchParams }: { searchParams: Promise<{ estado?: string; plano?: string }> }) {
  const { estado = '', plano = '' } = await searchParams;
  const { companies: all, plans } = await listCompanies();
  const m = businessMetrics(all);
  const state = Object.hasOwn(STATE, estado) ? (estado as StoreState) : null;
  const plan = plans.find((p) => p.code === plano) ?? null;
  const list = m.companies
    .filter((c) => (!state || c.state === state) && (!plan || c.plan_code === plan.code))
    .sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || b.monthly_cents - a.monthly_cents);
  const href = (s: string | null, p: string | null) => {
    const qs = new URLSearchParams({ ...(s ? { estado: s } : {}), ...(p ? { plano: p } : {}) }).toString();
    return `/developer/subscricoes${qs ? `?${qs}` : ''}`;
  };

  return (
    <>
      <PageHeader title="Planos contratados" subtitle={`Receita mensal estimada: ${formatPrice(m.mrr)} sem IVA. As lojas internas não entram nesta lista.`} />
      <div className="mb-5 grid gap-3 sm:grid-cols-3 sm:gap-4">
        {plans.map((p) => {
          const paying = m.paying.filter((c) => c.plan_code === p.code);
          const trials = m.companies.filter((c) => c.plan_code === p.code && c.state === 'trial' && c.method !== null).length;
          return <Kpi key={p.code} label={p.name} value={`${paying.length} ${paying.length === 1 ? 'pagante' : 'pagantes'}`}
            hint={`${formatPrice(paying.reduce((s, c) => s + c.monthly_cents, 0))}/mês${trials ? ` · ${trials} subscrita(s) em experiência` : ''}`} />;
        })}
      </div>
      <Tabs items={[
        { href: href(null, plan?.code ?? null), label: `Todos (${m.companies.length})`, active: !state },
        ...m.byState.map((s) => ({ href: href(s.state, plan?.code ?? null), label: `${STATE[s.state].label} (${s.count})`, active: state === s.state })),
      ]} />
      <Tabs items={[
        { href: href(state, null), label: 'Todos os planos', active: !plan },
        ...plans.map((p) => ({ href: href(state, p.code), label: p.name, active: plan?.code === p.code })),
      ]} />

      {list.length === 0 ? <EmptyState title="Nenhuma empresa com estes filtros" /> : (
        <div className="overflow-hidden rounded-2xl border border-line bg-surface">
          <div className={table.wrap}>
            <table className={table.table}>
              <thead><tr>
                <th className={table.th}>Empresa</th><th className={table.th}>Plano</th><th className={table.th}>Pagamento</th>
                <th className={`${table.th} text-right`}>Por mês</th><th className={table.th}>Datas</th><th className={table.th}>Estado</th>
              </tr></thead>
              <tbody>
                {list.map((c) => (
                  <tr key={c.id} className={table.row}>
                    <td data-cell="main" className={table.td}>
                      <Link href={`/developer/empresas/${c.id}`} className="font-semibold hover:underline">{c.name}</Link>
                      <span className="block text-xs text-muted">{c.stats?.owner_email ?? c.email ?? `/${c.slug}`}</span>
                    </td>
                    <td data-label="Plano" className={table.td}>{c.planName}</td>
                    <td data-label="Pagamento" className={table.td}>{c.method ? METHOD[c.method] : <span className="text-muted">Ainda não contratou</span>}</td>
                    <td data-label="Por mês" className={`${table.td} tnum text-right`}>
                      <span>{c.method ? formatPrice(c.monthly_cents) : '—'}{c.custom_monthly_cents != null && <span className="block text-xs text-muted">negociado</span>}</span>
                    </td>
                    <td data-label="Datas" className={table.td}>{nextLabel(c)}</td>
                    <td data-cell="side" className={table.td}><StateBadge state={c.state} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
