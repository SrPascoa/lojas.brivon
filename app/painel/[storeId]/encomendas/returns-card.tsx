import { ExternalLink, FileText } from 'lucide-react';
import { Card, Badge } from '@/components/painel/ui';
import { formatPrice } from '@/lib/format';
import { RETURN_REASONS } from '@/lib/notify';
import { centsToInput, formatDateTime } from '@/lib/painel';
import { serverClient } from '@/lib/supabase-server';
import { DecideReturnForm, FinishRefundButton, ReceiveReturnForm, RefundForm, RetryCreditNoteButton } from './returns-forms';

type Returns = {
  return_days: number;
  gift_card_cents?: number;
  invoice_issued?: boolean;
  returns: { id: string; status: string; reason: string; customer_note: string | null; staff_reply: string | null; created_at: string;
    received_at: string | null; restocked: boolean; items: { quantity: number; name: string; label: string | null; unit_cents: number }[] }[];
  refunds: {
    id: string; amount_cents: number; gift_card_cents?: number; status: string; reason: string | null; manual: boolean;
    created_at: string; error: string | null;
    credit_note_number?: string | null; credit_note_status?: string | null; credit_note_error?: string | null;
  }[];
};
type Payment = { provider: string; status: string; amount_cents: number; refunded_cents: number };

export const RETURN_STATUS: Record<string, { label: string; tone: string }> = {
  requested: { label: 'Por decidir', tone: 'bg-amber-soft text-amber' },
  approved: { label: 'Aprovada · à espera dos artigos', tone: 'bg-sky-50 text-sky-700' },
  rejected: { label: 'Recusada', tone: 'bg-elevated text-muted' },
  received: { label: 'Recebida · por reembolsar', tone: 'bg-violet-50 text-violet-700' },
  refunded: { label: 'Reembolsada', tone: 'bg-emerald-soft text-emerald' },
  cancelled: { label: 'Cancelada', tone: 'bg-elevated text-muted' },
};
const REFUND_STATUS: Record<string, { label: string; tone: string }> = {
  pending: { label: 'Pendente', tone: 'bg-amber-soft text-amber' },
  succeeded: { label: 'Feito', tone: 'bg-emerald-soft text-emerald' },
  failed: { label: 'Falhou', tone: 'bg-red-50 text-red-700' },
};
const PROVIDER: Record<string, string> = { stripe: 'Stripe', ifthenpay: 'ifthenpay', easypay: 'easypay' };

/** Devoluções pedidas pelo cliente, reembolsos feitos, notas de crédito e formulário para reembolsar. */
export async function ReturnsCard({ storeId, orderId, orderStatus, payments }: {
  storeId: string; orderId: string; orderStatus: string; payments: Payment[];
}) {
  const db = await serverClient();
  const { data } = await db.rpc('order_returns', { p_order_id: orderId }, { get: true });
  const r = data as Returns | null;
  if (!r) return null;
  const paid = payments.find((p) => ['succeeded', 'partially_refunded'].includes(p.status));
  const gcInitial = r.gift_card_cents ?? 0;
  const gcRefunded = r.refunds
    .filter((f) => ['succeeded', 'pending'].includes(f.status))
    .reduce((s, f) => s + (f.gift_card_cents ?? 0), 0);
  const pendingExt = r.refunds
    .filter((f) => f.status === 'pending')
    .reduce((s, f) => s + (f.amount_cents - (f.gift_card_cents ?? 0)), 0);
  const extRefundable = paid ? Math.max(0, paid.amount_cents - paid.refunded_cents - pendingExt) : 0;
  const gcRefundable = ['paid', 'processing', 'shipped', 'delivered'].includes(orderStatus) ? Math.max(0, gcInitial - gcRefunded) : 0;
  const refundable = extRefundable + gcRefundable;
  const hasPaidSource = Boolean(paid) || gcInitial > 0;
  const open = r.returns.find((x) => ['requested', 'approved', 'received'].includes(x.status));
  if (!hasPaidSource && r.returns.length === 0 && r.refunds.length === 0) return null;

  let suggestion = refundable;
  if (open?.status === 'received') {
    const { data: s } = await db.rpc('return_refund_suggestion', { p_return_id: open.id }, { get: true });
    if (typeof s === 'number') suggestion = Math.min(refundable, s);
  }
  const providerLabel = paid ? (PROVIDER[paid.provider] ?? paid.provider) : 'Cartão-oferta';

  return (
    <Card title="Devoluções e reembolsos">
      <div className="space-y-5">
        {r.returns.map((x) => (
          <div key={x.id} className="rounded-xl border border-line p-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold">Pedido de devolução · {formatDateTime(x.created_at)}</p>
              <Badge tone={RETURN_STATUS[x.status]?.tone}>{RETURN_STATUS[x.status]?.label ?? x.status}</Badge>
            </div>
            <p className="mt-1 text-muted">Motivo: {RETURN_REASONS[x.reason] ?? x.reason}</p>
            {x.customer_note && <p className="mt-2 rounded-lg bg-amber-soft p-3 text-amber">“{x.customer_note}”</p>}
            <ul className="mt-2 list-disc pl-5">
              {x.items.map((i, k) => <li key={k}>{i.quantity} × {i.name}{i.label && ` (${i.label})`} · {formatPrice(i.unit_cents * i.quantity)}</li>)}
            </ul>
            {x.staff_reply && <p className="mt-2 text-muted">Resposta: {x.staff_reply}</p>}
            {x.received_at && <p className="mt-1 text-xs text-muted">Recebida {formatDateTime(x.received_at)}{x.restocked ? ' · stock reposto' : ' · sem repor stock'}</p>}
            {x.status === 'requested' && <div className="mt-4 border-t border-elevated pt-4"><DecideReturnForm storeId={storeId} returnId={x.id} /></div>}
            {x.status === 'approved' && <div className="mt-4 border-t border-elevated pt-4"><ReceiveReturnForm storeId={storeId} returnId={x.id} /></div>}
          </div>
        ))}

        {r.refunds.length > 0 && (
          <ul className="space-y-2">
            {r.refunds.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-canvas p-3 text-sm">
                <span>
                  <strong className="tnum">{formatPrice(f.amount_cents)}</strong>
                  {!!f.gift_card_cents && ` (${formatPrice(f.gift_card_cents)} em cartão-oferta)`}
                  {f.manual && !f.gift_card_cents && ' · manual'} · {formatDateTime(f.created_at)}
                  {f.reason && <span className="block text-xs text-muted">{f.reason}</span>}
                  {f.status === 'failed' && f.error && <span className="block text-xs text-red-700">{f.error}</span>}
                  {f.credit_note_status === 'issued' && f.credit_note_number && (
                    <a href={`/painel/${storeId}/encomendas/${orderId}/nota-credito/${f.id}`} target="_blank" rel="noopener"
                      className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-brivon-blue hover:underline">
                      <FileText className="size-3.5" /> {f.credit_note_number} · PDF <ExternalLink className="size-3" />
                    </a>
                  )}
                  {f.credit_note_status === 'failed' && (
                    <span className="block text-xs text-red-700">Nota de crédito falhou: {f.credit_note_error ?? 'erro desconhecido'}</span>
                  )}
                </span>
                <span className="flex items-center gap-2">
                  <Badge tone={REFUND_STATUS[f.status]?.tone}>{REFUND_STATUS[f.status]?.label}</Badge>
                  {f.status === 'pending' && <FinishRefundButton storeId={storeId} refundId={f.id} />}
                  {f.status === 'succeeded' && r.invoice_issued && f.credit_note_status !== 'issued' && f.credit_note_status !== 'pending' && (
                    <RetryCreditNoteButton storeId={storeId} refundId={f.id}
                      label={f.credit_note_status === 'failed' ? 'Tentar nota de crédito' : 'Emitir nota de crédito'} />
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}

        {hasPaidSource && refundable > 0 && (!open || open.status === 'received') ? (
          <details className="rounded-xl border border-line p-4" open={open?.status === 'received'}>
            <summary className="-my-3 cursor-pointer py-3 text-sm font-semibold">
              {open ? 'Reembolsar a devolução' : ['paid', 'processing'].includes(orderStatus) ? 'Cancelar e reembolsar / reembolso parcial' : 'Reembolsar'}
            </summary>
            <div className="mt-4">
              <RefundForm storeId={storeId} orderId={orderId} maxInput={centsToInput(suggestion)} returnId={open?.id}
                canRestock={!open && ['paid', 'processing'].includes(orderStatus)} provider={providerLabel} />
            </div>
          </details>
        ) : hasPaidSource && refundable <= 0 && pendingExt === 0 ? (
          <p className="text-sm text-muted">O pagamento foi reembolsado na totalidade.</p>
        ) : null}
        <p className="text-xs text-muted">Prazo de devolução para os clientes: {r.return_days} dias depois da entrega.</p>
      </div>
    </Card>
  );
}
