import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Badge } from '@/components/painel/ui';
import { ROLE_LABELS, platformHost } from '@/lib/auth';
import { listCompanies, METHOD, requireConsole } from '@/lib/console';
import { formatPrice } from '@/lib/format';
import { centsToInput, formatDate, formatDateTime, timeAgo, UUID_RE } from '@/lib/painel';
import { VERTICALS, verticalOf, type StoreSettings } from '@/lib/verticals';
import { setStoreStatus } from '../../actions';
import { StorePlanForm } from '../../forms';
import { PROVIDER_LABELS, STATUS } from '../../labels';
import { InternalBadge, StateBadge } from '../../ui';
import { AccessLinkButton, ExtendTrialForm, InternalToggle, StoreOwnerForm, StoreStatusButton, SupportStartForm } from './forms';

// Ficha de uma empresa para a equipa Brivon: números agregados, equipa, integrações, faturas e acessos de suporte.
// Os dados internos da loja (encomendas, clientes…) só se consultam em modo suporte (só leitura, com registo).

type Overview = {
  sales: {
    month_cents: number; month_orders: number; prev_month_cents: number; prev_month_orders: number;
    total_cents: number; total_orders: number; last_order_at: string | null;
  };
  products_total: number;
  products_active: number;
  customers: number;
  open_returns: number;
  team: { member_id: string; user_id: string; email: string; role: string; created_at: string; last_sign_in_at: string | null; confirmed: boolean }[];
  integrations: { provider: string; mode: 'test' | 'live'; is_active: boolean; has_secret: boolean; connected_at: string | null; last_error: string | null }[];
  domains: { hostname: string; verified: boolean; primary: boolean }[];
  support_sessions: { id: string; admin_email: string; reason: string; started_at: string; expires_at: string; ended_at: string | null; active: boolean }[];
};

export default async function PlatformStorePage({ params }: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await params;
  const { user, db } = await requireConsole();
  if (!UUID_RE.test(storeId)) notFound();

  const [{ data: store }, { data: overviewData }, { data: invoices }, { data: membership }, { companies, plans, statsReady }] = await Promise.all([
    db.from('stores')
      .select('id, name, slug, status, settings, legal_name, nif, email, phone, plan_code, billing_status, trial_ends_at, custom_monthly_cents, custom_commission_bp, created_at')
      .eq('id', storeId).is('deleted_at', null).maybeSingle(),
    db.rpc('platform_store_overview', { p_store_id: storeId }),
    db.from('platform_invoices')
      .select('id, invoice_code, period_month, total_cents, status, due_at, paid_at')
      .eq('store_id', storeId).is('deleted_at', null).order('period_month', { ascending: false }).limit(12),
    db.from('store_members').select('role').eq('store_id', storeId).eq('user_id', user.id).is('deleted_at', null).maybeSingle(),
    listCompanies(),
  ]);
  const company = companies.find((c) => c.id === storeId);
  if (!store || !overviewData || !company) notFound();

  const o = overviewData as Overview;
  const host = platformHost();
  const activeSession = o.support_sessions.find((s) => s.active && s.admin_email === user.email);
  const pendingInvoices = (invoices ?? []).filter((i) => i.status === 'issued');
  const salesDelta = o.sales.prev_month_cents > 0
    ? Math.round(((o.sales.month_cents - o.sales.prev_month_cents) / o.sales.prev_month_cents) * 100)
    : null;

  const kpis: [string, string, string][] = [
    ['Vendas este mês', formatPrice(o.sales.month_cents),
      salesDelta == null ? `mês anterior: ${formatPrice(o.sales.prev_month_cents)}` : `${salesDelta >= 0 ? '+' : ''}${salesDelta}% vs mês anterior`],
    ['Encomendas este mês', String(o.sales.month_orders), `mês anterior: ${o.sales.prev_month_orders}`],
    ['Vendas desde o início', formatPrice(o.sales.total_cents),
      `${o.sales.total_orders} encomendas · última ${o.sales.last_order_at ? timeAgo(o.sales.last_order_at) : '—'}`],
    ['Catálogo', `${o.products_active} / ${o.products_total}`, 'produtos publicados / total'],
    ['Clientes', String(o.customers), `${o.open_returns} devolução(ões) por tratar`],
    ['Faturas Brivon em aberto', String(pendingInvoices.length),
      formatPrice(pendingInvoices.reduce((sum, i) => sum + i.total_cents, 0))],
  ];

  return (
    <div className="space-y-6">
      <div>
        <Link href="/developer/empresas" className="text-sm font-semibold text-brivon-blue hover:underline">← Empresas</Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-semibold sm:text-3xl">{store.name}</h1>
              <Badge tone={STATUS[store.status].tone}>{STATUS[store.status].label}</Badge>
              <StateBadge state={company.state} />
              <InternalBadge company={company} />
            </div>
            <p className="mt-1 text-sm text-muted">
              <a href={`/${store.slug}`} target="_blank" rel="noopener" className="hover:underline">{host}/{store.slug} ↗</a>
              {' · '}{VERTICALS[verticalOf(store.settings as StoreSettings)].label}
              {' · '}criada em {formatDate(store.created_at)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {membership && (
              <Link href={`/painel/${store.id}`} className="inline-flex h-11 items-center rounded-lg border border-line-strong bg-surface px-5 text-sm font-semibold hover:bg-elevated">
                Abrir painel (é membro)
              </Link>
            )}
            <StoreStatusButton name={store.name} active={store.status === 'active'}
              action={setStoreStatus.bind(null, store.id, store.status === 'active' ? 'suspended' : 'active')} />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        {kpis.map(([label, val, sub]) => (
          <div key={label} className="rounded-card border border-line bg-surface p-3.5 sm:p-5">
            <p className="text-sm text-muted">{label}</p>
            <p className="tnum mt-1 font-display text-[clamp(1.0625rem,5.4vw,1.5rem)] font-bold">{val}</p>
            <p className="text-xs text-muted">{sub}</p>
          </div>
        ))}
      </div>

      <section className="rounded-card border border-line bg-surface p-4 sm:p-6">
        <h2 className="text-xl font-semibold">Plano contratado</h2>
        <p className="mt-1 text-sm text-muted">
          {company.method
            ? <>{company.planName} · {formatPrice(company.monthly_cents)}/mês sem IVA{company.custom_monthly_cents != null && ' (negociado)'} · {METHOD[company.method]}</>
            : 'Sem plano escolhido (acesso completo durante a experiência)'}
          {company.next_at && ` · ${company.state === 'trial' ? 'experiência até' : company.state === 'grace' ? 'cortesia até' : company.method === 'transfer' ? 'pago até'
            : company.sub?.cancel_at_period_end ? 'cancela a' : 'próxima cobrança a'} ${formatDate(company.next_at)}`}
        </p>
        {company.method === 'stripe' ? (
          <p className="mt-4 rounded-xl bg-canvas p-4 text-sm text-muted">Subscrição gerida pela Stripe: a empresa muda de plano, cartão ou cancela no próprio painel. Alterar aqui seria substituído na próxima cobrança.</p>
        ) : (
          <div className="mt-4 space-y-5">
            <StorePlanForm storeId={store.id} plans={plans.map((p) => ({ value: p.code, label: p.name }))}
              planCode={store.plan_code} billingStatus={store.billing_status} customMonthly={centsToInput(store.custom_monthly_cents)} />
            {statsReady && ['trial', 'cancelled'].includes(store.billing_status) && (
              <div className="border-t border-line pt-5"><ExtendTrialForm storeId={store.id} /></div>
            )}
          </div>
        )}
      </section>

      <section className="rounded-card border border-line bg-surface p-4 sm:p-6">
        <h2 className="text-xl font-semibold">Modo suporte</h2>
        <p className="mt-1 text-sm text-muted">
          Abre o painel desta loja tal como o owner o vê, mas só para consulta: a base de dados recusa qualquer alteração.
          Cada acesso fica registado com o motivo e é visível para a empresa.
        </p>
        <div className="mt-4">
          {activeSession ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-soft px-4 py-3 text-sm">
              <p>
                <span className="font-semibold text-amber">Sessão ativa até {formatDateTime(activeSession.expires_at)}</span>
                <span className="text-muted"> · {activeSession.reason}</span>
              </p>
              <Link href={`/painel/${store.id}`} className="rounded-lg bg-ink px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700">
                Abrir painel da loja
              </Link>
            </div>
          ) : (
            <SupportStartForm storeId={store.id} />
          )}
        </div>
        {o.support_sessions.length > 0 && (
          <details className="mt-5">
            <summary className="cursor-pointer py-2.5 text-sm font-semibold text-brivon-blue md:py-0">Histórico de acessos ({o.support_sessions.length})</summary>
            <ul className="mt-3 divide-y divide-elevated text-sm">
              {o.support_sessions.map((s) => (
                <li key={s.id} className="flex flex-wrap justify-between gap-2 py-2">
                  <span className="min-w-0">
                    <span className="font-medium">{s.admin_email}</span>
                    <span className="text-muted"> · {s.reason}</span>
                  </span>
                  <span className="text-xs text-muted">
                    {formatDateTime(s.started_at)} → {s.active ? 'ativa' : formatDateTime(s.ended_at ?? s.expires_at)}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-card border border-line bg-surface p-4 sm:p-6">
          <h2 className="text-xl font-semibold">Dados da empresa</h2>
          <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 [overflow-wrap:anywhere] sm:gap-x-6 gap-y-2 text-sm">
            <dt className="text-muted">Nome legal</dt><dd>{store.legal_name || '—'}</dd>
            <dt className="text-muted">NIF</dt><dd>{store.nif || '—'}</dd>
            <dt className="text-muted">E-mail</dt><dd>{store.email ? <a href={`mailto:${store.email}`} className="hover:underline">{store.email}</a> : '—'}</dd>
            <dt className="text-muted">Telefone</dt><dd>{store.phone || '—'}</dd>
            <dt className="text-muted">Domínios</dt>
            <dd>
              {o.domains.length === 0 ? 'Só o link Brivon' : o.domains.map((d) => (
                <span key={d.hostname} className="mr-2 inline-block">
                  {d.hostname} {d.verified ? '✓' : '(por verificar)'}
                </span>
              ))}
            </dd>
          </dl>
          {statsReady && (
            <div className="mt-5 border-t border-line pt-4">
              <p className="mb-2 text-xs text-muted">Uma loja interna (demonstração ou teste) não conta nas métricas nem recebe faturas da Brivon.</p>
              <InternalToggle storeId={store.id} internal={company.internal} />
            </div>
          )}
        </section>

        <section className="rounded-card border border-line bg-surface p-4 sm:p-6">
          <h2 className="text-xl font-semibold">Integrações</h2>
          {o.integrations.length === 0 ? (
            <p className="mt-4 text-sm text-muted">A empresa ainda não ligou nenhum serviço (pagamentos, faturação, envios ou e-mail).</p>
          ) : (
            <ul className="mt-4 divide-y divide-elevated text-sm">
              {o.integrations.map((i) => (
                <li key={`${i.provider}-${i.mode}`} className="py-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">{PROVIDER_LABELS[i.provider] ?? i.provider}</span>
                    <span className="flex items-center gap-1.5 text-xs">
                      <span className={`rounded-full px-2 py-0.5 font-semibold ${i.mode === 'live' ? 'bg-emerald-soft text-emerald' : 'bg-elevated text-muted'}`}>
                        {i.mode === 'live' ? 'Produção' : 'Teste'}
                      </span>
                      <span className={`rounded-full px-2 py-0.5 font-semibold ${i.is_active && i.has_secret ? 'bg-emerald-soft text-emerald' : 'bg-amber-soft text-amber'}`}>
                        {!i.has_secret ? 'Sem chave' : i.is_active ? 'Ativa' : 'Desligada'}
                      </span>
                    </span>
                  </div>
                  {i.last_error && <p className="mt-1 break-words text-xs text-red-700">Último erro: {i.last_error}</p>}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="rounded-card border border-line bg-surface p-4 sm:p-6">
        <h2 className="text-xl font-semibold">Equipa ({o.team.length})</h2>
        <ul className="mt-4 divide-y divide-elevated">
          {o.team.map((m) => (
            <li key={m.member_id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
              <div>
                <p className="font-medium">{m.email}</p>
                <p className="text-xs text-muted">
                  {ROLE_LABELS[m.role] ?? m.role} · {m.last_sign_in_at ? `último acesso ${timeAgo(m.last_sign_in_at)}` : 'convite por aceitar'}
                </p>
              </div>
              <AccessLinkButton storeId={store.id} userId={m.user_id} label={m.last_sign_in_at ? 'Link para nova palavra-passe' : 'Gerar novo convite'} />
            </li>
          ))}
        </ul>
        <div className="mt-5 border-t border-line pt-5">
          <StoreOwnerForm storeId={store.id} />
        </div>
      </section>

      <section className="rounded-card border border-line bg-surface p-4 sm:p-6">
        <h2 className="text-xl font-semibold">Faturas da Brivon a esta empresa</h2>
        {(invoices ?? []).length === 0 ? (
          <p className="mt-4 text-sm text-muted">Ainda não há faturas emitidas para esta empresa.</p>
        ) : (
          <ul className="mt-4 divide-y divide-elevated text-sm">
            {(invoices ?? []).map((inv) => (
              <li key={inv.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                <span><span className="font-mono text-xs font-bold">{inv.invoice_code}</span> · {inv.period_month}</span>
                <span className="flex items-center gap-3">
                  <span className="tnum font-semibold">{formatPrice(inv.total_cents)}</span>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${inv.status === 'paid' ? 'bg-emerald-soft text-emerald' : 'bg-amber-soft text-amber'}`}>
                    {inv.status === 'paid' ? `Paga ${formatDate(inv.paid_at)}` : `Emitida · vence ${formatDate(inv.due_at)}`}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
