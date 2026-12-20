import Link from 'next/link';
import { HBars } from '@/components/painel/charts';
import { Badge, Card, EmptyState, PageHeader, table } from '@/components/painel/ui';
import { formatPrice } from '@/lib/format';
import { can, formatDate, formatDateTime, orderNumber, PAYMENT_METHOD, requirePermission } from '@/lib/painel';

type Finance = {
  monthly: { month: string; orders: number; gross_cents: number; tax_cents: number; shipping_cents: number; discount_cents: number }[];
  tax_by_rate: { rate_bp: number; gross_cents: number; tax_cents: number }[];
  by_method: { method: string; payments: number; amount_cents: number }[];
  refunded_cents: number;
};

const BILLING: Record<string, string> = { trial: 'período experimental', active: 'ativo', past_due: 'pagamento em falta', cancelled: 'cancelado' };

const monthFmt = new Intl.DateTimeFormat('pt-PT', { month: 'long', year: 'numeric', timeZone: 'UTC' });

type PlanSummary = {
  plan_code: string; plan_name: string; billing_status: string; monthly_cents: number; commission_bp: number;
  max_products: number | null; max_members: number | null; products_used: number; members_used: number;
  current_month: { orders: number; net_sales_cents: number; commission_cents: number; estimated_subtotal_cents: number };
};

type PlatformInvoice = {
  id: string; invoice_code: string; period_month: string; net_sales_cents: number;
  subscription_cents: number; commission_cents: number; tax_cents: number; total_cents: number;
  status: string; due_at: string; paid_at: string | null;
};

export default async function FinancePage({ params }: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await params;
  const { db, role } = await requirePermission(storeId, 'orders');
  const manageStore = can(role, 'store');
  const [{ data }, { data: payments }, planRes, platInvRes] = await Promise.all([
    db.rpc('store_finance', { p_store_id: storeId }, { get: true }),
    db.from('payments').select('id, method, status, amount_cents, paid_at, created_at, orders (id, number)')
      .eq('store_id', storeId).order('created_at', { ascending: false }).limit(15),
    manageStore ? db.rpc('store_plan_summary', { p_store_id: storeId }, { get: true }) : Promise.resolve({ data: null }),
    manageStore
      ? db.from('platform_invoices')
          .select('id, invoice_code, period_month, net_sales_cents, subscription_cents, commission_cents, tax_cents, total_cents, status, due_at, paid_at')
          .eq('store_id', storeId).is('deleted_at', null).order('period_month', { ascending: false }).limit(12)
      : Promise.resolve({ data: [] }),
  ]);
  const plan = (planRes?.data ?? null) as PlanSummary | null;
  const platformInvoices = (platInvRes?.data ?? []) as PlatformInvoice[];
  const f = data as Finance;
  const gross = f.monthly.reduce((s, m) => s + m.gross_cents, 0);
  const tax = f.monthly.reduce((s, m) => s + m.tax_cents, 0);
  const shipping = f.monthly.reduce((s, m) => s + m.shipping_cents, 0);
  const orders = f.monthly.reduce((s, m) => s + m.orders, 0);
  const base = `/painel/${storeId}`;

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Finanças" subtitle="Últimos 12 meses · valores com IVA incluído, apenas encomendas pagas." />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {[
          ['Faturação bruta', formatPrice(gross), `${orders} encomendas`],
          ['Faturação sem IVA', formatPrice(gross - tax), 'base tributável'],
          ['IVA liquidado', formatPrice(tax), 'a entregar ao Estado'],
          ['Reembolsado', formatPrice(f.refunded_cents), `portes cobrados: ${formatPrice(shipping)}`],
        ].map(([label, value, hint]) => (
          <div key={label} className="rounded-2xl border border-line bg-surface p-3.5 sm:p-5">
            <p className="text-sm text-muted">{label}</p>
            <p className="tnum font-display text-[clamp(1.0625rem,5.4vw,1.5rem)] font-bold">{value}</p>
            <p className="text-xs text-muted">{hint}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Faturação por mês">
          {f.monthly.length === 0 ? <EmptyState title="Sem vendas nos últimos 12 meses" /> : (
            <HBars rows={[...f.monthly].reverse().map((m) => ({ label: monthFmt.format(new Date(`${m.month}-01`)), value: m.gross_cents }))} />
          )}
        </Card>
        <div className="space-y-6">
          <Card title="IVA por taxa" padded={false}>
            <div className={table.wrap}>
              <table className="w-full text-left text-sm">
                <thead><tr><th className={table.th}>Taxa</th><th className={`${table.th} text-right`}>Base</th><th className={`${table.th} text-right`}>IVA</th></tr></thead>
                <tbody>
                  {f.tax_by_rate.map((t) => (
                    <tr key={t.rate_bp}>
                      <td className={table.td}>{t.rate_bp / 100}%</td>
                      <td className={`${table.td} tnum text-right`}>{formatPrice(t.gross_cents - t.tax_cents)}</td>
                      <td className={`${table.td} tnum text-right font-semibold`}>{formatPrice(t.tax_cents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="px-5 py-3 text-xs text-muted">Só artigos. O IVA dos portes está incluído no total liquidado acima. Para a declaração periódica, use as faturas certificadas (Moloni).</p>
          </Card>
          <Card title="Métodos de pagamento">
            {f.by_method.length === 0 ? <EmptyState title="Sem pagamentos" /> : (
              <HBars rows={f.by_method.map((m) => ({ label: `${PAYMENT_METHOD[m.method]} · ${m.payments}`, value: m.amount_cents }))} />
            )}
          </Card>
        </div>
      </div>

      <Card title="Pagamentos recentes" padded={false} className="mt-6">
        <div className={table.wrap}>
          <table className={table.table}>
            <thead><tr>
              <th className={table.th}>Data</th><th className={table.th}>Encomenda</th><th className={table.th}>Método</th>
              <th className={`${table.th} text-right`}>Valor</th><th className={table.th}>Estado</th>
            </tr></thead>
            <tbody>
              {(payments ?? []).map((p) => {
                const o = p.orders as unknown as { id: string; number: number } | null;
                return (
                  <tr key={p.id} className={table.row}>
                    <td data-label="Data" className={`${table.td} text-muted`}>{formatDateTime(p.paid_at ?? p.created_at)}</td>
                    <td data-cell="main" className={table.td}>{o && <Link href={`${base}/encomendas/${o.id}`} className="font-semibold hover:underline">{orderNumber(o.number)}</Link>}</td>
                    <td data-label="Método" className={table.td}>{PAYMENT_METHOD[p.method]}</td>
                    <td data-label="Valor" className={`${table.td} tnum text-right`}>{formatPrice(p.amount_cents)}</td>
                    <td data-cell="side" className={table.td}>
                      <Badge tone={p.status === 'succeeded' ? 'bg-emerald-soft text-emerald' : p.status === 'pending' ? 'bg-amber-soft text-amber' : 'bg-elevated text-muted'}>
                        {p.status === 'succeeded' ? 'Pago' : p.status === 'pending' ? 'Pendente' : p.status === 'expired' ? 'Expirado' : p.status}
                      </Badge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {plan && (
        <Card title={`Plano Brivon · ${plan.billing_status === 'trial' ? 'Experiência grátis' : plan.plan_name}`} className="mt-6"
          action={<Link href={`${base}/plano`} className="text-xs font-semibold text-brivon-blue hover:underline">Gerir plano e pagamento →</Link>}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl bg-canvas p-4">
              <p className="text-xs text-muted">Mensalidade</p>
              <p className="tnum mt-1 font-display text-lg font-bold">{formatPrice(plan.billing_status === 'trial' ? 0 : plan.monthly_cents)}/mês</p>
              <p className="text-xs text-muted">
                {plan.billing_status === 'trial'
                  ? 'período experimental · escolha um plano antes de terminar'
                  : `sem IVA · sem comissões sobre as vendas · ${BILLING[plan.billing_status] ?? plan.billing_status}`}
              </p>
            </div>
            <div className="rounded-xl bg-canvas p-4">
              <p className="text-xs text-muted">Utilização atual</p>
              <p className="tnum mt-1 font-semibold">
                {plan.products_used}{plan.billing_status !== 'trial' && plan.max_products ? ` / ${plan.max_products}` : ''} produtos
                {' · '}{plan.members_used}{plan.billing_status !== 'trial' && plan.max_members ? ` / ${plan.max_members}` : ''} membros
              </p>
              <p className="text-xs text-muted">
                {plan.billing_status === 'trial' ? 'Sem limites durante a experiência' : plan.max_products ? 'Limites do plano atual' : 'Catálogo e equipa ilimitados'}
              </p>
            </div>
          </div>

          {platformInvoices.length > 0 && (
            <div className={`${table.wrap} mt-5 rounded-xl border border-line`}>
              <table className={table.table}>
                <thead><tr>
                  <th className={table.th}>Fatura Brivon</th><th className={table.th}>Mês</th>
                  <th className={`${table.th} text-right`}>Mensalidade</th>
                  <th className={`${table.th} text-right`}>Total c/ IVA</th><th className={table.th}>Vencimento</th><th className={table.th}>Estado</th>
                </tr></thead>
                <tbody>
                  {platformInvoices.map((inv) => (
                    <tr key={inv.id} className={table.row}>
                      <td data-cell="main" className={`${table.td} font-mono text-xs font-bold`}>{inv.invoice_code}</td>
                      <td data-label="Mês" className={table.td}>{inv.period_month}</td>
                      <td data-label="Mensalidade" className={`${table.td} tnum text-right`}><span>{formatPrice(inv.subscription_cents)}{inv.commission_cents > 0 && ` + ${formatPrice(inv.commission_cents)}`}</span></td>
                      <td data-label="Total c/ IVA" className={`${table.td} tnum text-right font-semibold`}>{formatPrice(inv.total_cents)}</td>
                      <td data-label="Vencimento" className={`${table.td} text-muted`}>{formatDate(inv.due_at)}</td>
                      <td data-cell="side" className={table.td}>
                        <Badge tone={inv.status === 'paid' ? 'bg-emerald-soft text-emerald' : 'bg-amber-soft text-amber'}>
                          {inv.status === 'paid' ? 'Paga' : 'Em aberto'}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
