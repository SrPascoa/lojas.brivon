import Link from 'next/link';
import { Badge, EmptyState, LinkButton, PageHeader, SearchBox, table, Tabs } from '@/components/painel/ui';
import { platformHost } from '@/lib/auth';
import { listCompanies, type Company } from '@/lib/console';
import { formatPrice } from '@/lib/format';
import { formatDate, timeAgo } from '@/lib/painel';
import { VERTICALS, verticalOf } from '@/lib/verticals';
import { STATUS } from '../labels';
import { InternalBadge, MigrationNotice, StateBadge } from '../ui';

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const VIEWS: { id: string; label: string; test: (c: Company) => boolean }[] = [
  { id: 'todas', label: 'Todas', test: () => true },
  { id: 'publicadas', label: 'Publicadas', test: (c) => c.status === 'active' },
  { id: 'rascunho', label: 'Rascunho', test: (c) => c.status === 'draft' },
  { id: 'suspensas', label: 'Suspensas', test: (c) => c.status === 'suspended' },
  { id: 'internas', label: 'Internas', test: (c) => c.internal },
];

export default async function CompaniesPage({ searchParams }: { searchParams: Promise<{ q?: string; ver?: string }> }) {
  const { q = '', ver } = await searchParams;
  const { companies, statsReady } = await listCompanies();
  const view = VIEWS.find((v) => v.id === ver) ?? VIEWS[0];
  const needle = fold(q.trim());
  const list = companies.filter(view.test).filter((c) => !needle
    || [c.name, c.slug, c.nif, c.email, c.stats?.owner_email].some((v) => v && fold(v).includes(needle)));

  return (
    <>
      <PageHeader title="Empresas" subtitle={`${companies.length} lojas em ${platformHost()}`}
        actions={<LinkButton href="/developer/empresas/nova" variant="brand">Nova empresa</LinkButton>} />
      {!statsReady && <MigrationNotice what="Owner, vendas e catálogo ainda não aparecem." />}
      <Tabs items={VIEWS.map((v) => ({
        href: `/developer/empresas?ver=${v.id}${q ? `&q=${encodeURIComponent(q)}` : ''}`,
        active: v === view, label: `${v.label} (${companies.filter(v.test).length})`,
      }))} />
      <SearchBox action="/developer/empresas" defaultValue={q} placeholder="Nome, link, NIF ou e-mail" hidden={{ ver: view.id }} />

      {list.length === 0 ? <EmptyState title="Nenhuma empresa encontrada">Experimente outra pesquisa ou outro filtro.</EmptyState> : (
        <div className="overflow-hidden rounded-2xl border border-line bg-surface">
          <div className={table.wrap}>
            <table className={table.table}>
              <thead><tr>
                <th className={table.th}>Empresa</th><th className={table.th}>Plano</th><th className={table.th}>Loja</th>
                <th className={`${table.th} text-right`}>Vendas 30 dias</th><th className={`${table.th} text-right`}>Produtos</th><th className={table.th}>Criada</th>
              </tr></thead>
              <tbody>
                {list.map((c) => (
                  <tr key={c.id} className={table.row}>
                    <td data-cell="main" className={table.td}>
                      <Link href={`/developer/empresas/${c.id}`} className="font-semibold hover:underline">{c.name}</Link>{' '}
                      <InternalBadge company={c} />
                      <span className="block text-xs text-muted">/{c.slug} · {VERTICALS[verticalOf(c.settings)].label}</span>
                      {c.stats?.owner_email && <span className="block text-xs text-muted">{c.stats.owner_email}</span>}
                    </td>
                    <td data-label="Plano" className={table.td}>
                      <span className="inline-flex flex-wrap items-center gap-2"><span className="font-medium">{c.planName}</span><StateBadge state={c.state} /></span>
                    </td>
                    <td data-cell="side" className={table.td}><Badge tone={STATUS[c.status].tone}>{STATUS[c.status].label}</Badge></td>
                    <td data-label="Vendas 30 dias" className={`${table.td} tnum text-right`}>
                      <span>
                        {c.stats ? formatPrice(c.stats.sales_30d_cents) : '—'}
                        {c.stats?.last_order_at && <span className="block text-xs text-muted">última {timeAgo(c.stats.last_order_at)}</span>}
                      </span>
                    </td>
                    <td data-label="Produtos" className={`${table.td} tnum text-right`}>{c.stats?.products ?? '—'}</td>
                    <td data-label="Criada" className={`${table.td} whitespace-nowrap`}>{formatDate(c.created_at)}</td>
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
