import Link from 'next/link';
import { MiniSubmit } from '@/components/form-ui';
import { Badge, Card, EmptyState, PageHeader, table } from '@/components/painel/ui';
import { currentMonth, listCompanies, requireConsole } from '@/lib/console';
import { formatPrice } from '@/lib/format';
import { formatDate } from '@/lib/painel';
import { markInvoicePaidAction } from '../actions';
import { GenerateInvoicesForm } from '../forms';
import { Kpi } from '../ui';

type Invoice = {
  id: string; invoice_code: string; store_id: string; period_month: string; subtotal_cents: number; total_cents: number;
  status: 'issued' | 'paid' | 'void'; due_at: string; paid_at: string | null; stores: { name: string } | null;
};

export default async function BillingPage() {
  const { db } = await requireConsole();
  const year = currentMonth().slice(0, 4);
  const [{ data, error }, { data: transfersData }, { companies }] = await Promise.all([
    db.from('platform_invoices')
      .select('id, invoice_code, store_id, period_month, subtotal_cents, total_cents, status, due_at, paid_at, stores (name)')
      .is('deleted_at', null).order('created_at', { ascending: false }).limit(500),
    db.from('platform_transfers').select('net_cents').eq('status', 'confirmed').is('deleted_at', null).gte('decided_at', `${year}-01-01`),
    listCompanies(),
  ]);
  if (error) throw new Error(error.message);
  const invoices = data as unknown as Invoice[];
  const open = invoices.filter((i) => i.status === 'issued');
  const overdue = open.filter((i) => new Date(i.due_at) < new Date());
  const paid = invoices.filter((i) => i.status === 'paid' && i.paid_at && i.paid_at >= `${year}-01-01`);
  const sum = (list: Invoice[], key: 'total_cents' | 'subtotal_cents') => list.reduce((s, i) => s + i[key], 0);
  const transfers = (transfersData ?? []) as { net_cents: number }[];
  // As mesmas condições de platform_generate_invoices.
  const direct = companies.filter((c) => !c.internal && c.method === 'direct' && c.status !== 'draft' && !c.sub?.stripe_subscription_id);

  return (
    <>
      <PageHeader title="Faturação" subtitle="Faturas da Brivon às empresas com acordo direto. Quem paga pela Stripe recebe a fatura da Stripe." />
      <div className="mb-5 grid gap-3 sm:grid-cols-3 sm:gap-4">
        <Kpi label="Por receber" value={formatPrice(sum(open, 'total_cents'))} hint={`${open.length} em aberto, ${overdue.length} vencidas (com IVA)`} />
        <Kpi label={`Faturas pagas em ${year}`} value={formatPrice(sum(paid, 'subtotal_cents'))} hint={`${paid.length} faturas, sem IVA`} />
        <Kpi label={`Transferências em ${year}`} value={formatPrice(transfers.reduce((s, t) => s + t.net_cents, 0))} hint={`${transfers.length} confirmadas, sem IVA`} />
      </div>

      <Card title="Emitir faturação do mês" className="mb-5">
        <p className="mb-4 text-sm text-muted">
          {direct.length === 0 ? 'Neste momento nenhuma empresa está em acordo direto.'
            : `Abrange ${direct.length} ${direct.length === 1 ? 'empresa' : 'empresas'} em acordo direto: ${direct.slice(0, 6).map((c) => c.name).join(', ')}${direct.length > 6 ? '…' : ''}.`}
          {' '}Mensalidade + IVA 23%. Repetir o mesmo mês não duplica faturas. É um registo interno: a fatura certificada emite-se à parte.
        </p>
        <GenerateInvoicesForm defaultMonth={currentMonth()} />
      </Card>

      {invoices.length === 0 ? <EmptyState title="Ainda não há faturas emitidas" /> : (
        <div className="overflow-hidden rounded-2xl border border-line bg-surface">
          <div className={table.wrap}>
            <table className={table.table}>
              <thead><tr>
                <th className={table.th}>Documento</th><th className={table.th}>Empresa</th><th className={table.th}>Mês</th>
                <th className={`${table.th} text-right`}>Sem IVA</th><th className={`${table.th} text-right`}>Total</th><th className={table.th}>Estado</th><th className={table.th} />
              </tr></thead>
              <tbody>
                {invoices.map((i) => (
                  <tr key={i.id} className={table.row}>
                    <td data-cell="main" className={`${table.td} font-mono text-xs font-bold`}>{i.invoice_code}</td>
                    <td data-label="Empresa" className={table.td}><Link href={`/developer/empresas/${i.store_id}`} className="font-medium hover:underline">{i.stores?.name ?? '—'}</Link></td>
                    <td data-label="Mês" className={table.td}>{i.period_month}</td>
                    <td data-label="Sem IVA" className={`${table.td} tnum text-right`}>{formatPrice(i.subtotal_cents)}</td>
                    <td data-label="Total" className={`${table.td} tnum text-right font-semibold`}>{formatPrice(i.total_cents)}</td>
                    <td data-cell="side" className={table.td}>
                      {i.status === 'paid' ? <Badge tone="bg-emerald-soft text-emerald">Paga a {formatDate(i.paid_at)}</Badge>
                        : i.status === 'void' ? <Badge>Anulada</Badge>
                        : overdue.includes(i) ? <Badge tone="bg-red-50 text-red-700">Venceu a {formatDate(i.due_at)}</Badge>
                        : <Badge tone="bg-amber-soft text-amber">Vence a {formatDate(i.due_at)}</Badge>}
                    </td>
                    <td data-cell="actions" className={`${table.td} text-right`}>
                      {i.status === 'issued' && <form action={markInvoicePaidAction.bind(null, i.id)}><MiniSubmit>Marcar paga</MiniSubmit></form>}
                    </td>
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
