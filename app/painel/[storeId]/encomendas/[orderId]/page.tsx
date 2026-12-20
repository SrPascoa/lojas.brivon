import { ExternalLink, FileText } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Badge, Card, LinkButton, PageHeader, table } from '@/components/painel/ui';
import { formatPrice } from '@/lib/format';
import {
  formatDateTime, NEXT_STATUS, ORDER_STATUS, orderNumber, PAYMENT_METHOD, requirePermission, UUID_RE,
} from '@/lib/painel';
import { CttLabelForm, RefreshTrackingButton, ShipmentForm, StaffNoteForm, StatusButton } from '../forms';
import { IssueInvoiceButton } from '../invoice-button';
import { ReturnsCard } from '../returns-card';
import { invoicingConfigured } from '@/lib/invoicing';
import { cttConfigured, type TrackingEvent } from '@/lib/shipping/ctt';
import { adminClient } from '@/lib/supabase-server';

type Address = { name?: string; line1?: string; line2?: string; postal_code?: string; city?: string; country?: string };

const PAYMENT_STATUS: Record<string, { label: string; tone: string }> = {
  pending: { label: 'Pendente', tone: 'bg-amber-soft text-amber' },
  succeeded: { label: 'Pago', tone: 'bg-emerald-soft text-emerald' },
  failed: { label: 'Falhou', tone: 'bg-red-50 text-red-700' },
  expired: { label: 'Expirado', tone: 'bg-elevated text-muted' },
  cancelled: { label: 'Cancelado', tone: 'bg-elevated text-muted' },
  refunded: { label: 'Reembolsado', tone: 'bg-red-50 text-red-700' },
  partially_refunded: { label: 'Reembolso parcial', tone: 'bg-amber-soft text-amber' },
};
const CARRIER: Record<string, string> = { ctt: 'CTT', dpd: 'DPD', gls: 'GLS', pickup: 'Levantamento', other: 'Outra' };

function AddressBlock({ a }: { a: Address }) {
  return (
    <address className="text-sm not-italic leading-relaxed">
      <strong>{a.name}</strong><br />{a.line1}{a.line2 && <>, {a.line2}</>}<br />{a.postal_code} {a.city}{a.country && a.country !== 'PT' ? ` · ${a.country}` : ''}
    </address>
  );
}

export default async function OrderPage({ params }: { params: Promise<{ storeId: string; orderId: string }> }) {
  const { storeId, orderId } = await params;
  if (!UUID_RE.test(orderId)) notFound();
  const { db } = await requirePermission(storeId, 'orders');
  const base = `/painel/${storeId}`;

  // Colunas explícitas: staff_note não é legível pela API (só pela função order_staff_note).
  const [{ data: o }, { data: staffNote }] = await Promise.all([db.from('orders')
    .select(`id, number, status, placed_at, email, nif, customer_note, utm, shipping_snapshot, shipping_address, billing_address,
      subtotal_cents, discount_cents, shipping_cents, tax_cents, total_cents, gift_card_cents, coupon_code, invoice_number, invoice_status,
      customers (id, first_name, last_name, email, phone),
      order_items (id, product_id, product_name, variant_label, sku, quantity, unit_price_cents, discount_cents, total_cents, tax_rate_bp, tax_cents, product_variants (weight_g)),
      payments (id, provider, method, status, amount_cents, refunded_cents, mb_entity, mb_reference, paid_at, created_at),
      shipments (id, carrier, service, tracking_number, tracking_url, label_path, tracking_events, status, shipped_at, delivered_at, deleted_at),
      order_status_history (id, from_status, to_status, created_at, note)`)
    .eq('id', orderId).eq('store_id', storeId).is('deleted_at', null).maybeSingle(),
    db.rpc('order_staff_note', { p_order_id: orderId }, { get: true }),
  ]);
  if (!o) notFound();
  const customer = o.customers as unknown as { id: string; first_name: string | null; last_name: string | null; email: string; phone: string | null } | null;

  const status = ORDER_STATUS[o.status];
  const next = NEXT_STATUS[o.status] ?? [];
  const history = [...(o.order_status_history ?? [])].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const shipments = (o.shipments ?? []).filter((s: { deleted_at: string | null }) => !s.deleted_at);
  const customerName = [customer?.first_name, customer?.last_name].filter(Boolean).join(' ') || o.email;
  const ship = o.shipping_snapshot as { name?: string };
  const paid = ['paid', 'processing', 'shipped', 'delivered'].includes(o.status);
  // Estado da faturação e CTT: o erro técnico só se lê com a chave de serviço (não é exposto ao cliente).
  const [invoicing, ctt, invoiceError] = await Promise.all([
    invoicingConfigured(storeId),
    cttConfigured(storeId),
    o.invoice_status === 'failed'
      ? adminClient().from('orders').select('invoice_error').eq('id', o.id).single().then((r) => r.data?.invoice_error as string | null)
      : null,
  ]);
  const defaultWeightG = Math.max(100, (o.order_items as unknown as {
    quantity: number; product_variants?: { weight_g: number } | { weight_g: number }[] | null;
  }[]).reduce((sum, i) => {
    const pv = Array.isArray(i.product_variants) ? i.product_variants[0] : i.product_variants;
    return sum + i.quantity * (pv?.weight_g ?? 250);
  }, 0));

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title={`Encomenda ${orderNumber(o.number)}`}
        subtitle={<span className="flex flex-wrap items-center gap-2"><Badge tone={status.tone}>{status.label}</Badge> Feita a {formatDateTime(o.placed_at)}{o.utm?.demo && <Badge>Demonstração</Badge>}</span>}
        actions={<LinkButton href={`${base}/encomendas`} variant="secondary">← Encomendas</LinkButton>}
      />

      <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <div className="min-w-0 space-y-6">
          {(next.length > 0 || o.status === 'processing') && (
            <Card title="Próximo passo">
              <div className="flex flex-wrap items-start gap-3">
                {next.map((s) => (
                  <StatusButton key={s.to} storeId={storeId} orderId={o.id} to={s.to} label={s.label} danger={s.to === 'cancelled'} />
                ))}
              </div>
              {['paid', 'processing'].includes(o.status) && (
                <div className={next.length ? 'mt-5 border-t border-elevated pt-5' : ''}>
                  <p className="mb-3 text-sm font-semibold">Enviar encomenda</p>
                  {ctt.ready && <CttLabelForm storeId={storeId} orderId={o.id} defaultWeightG={defaultWeightG} sandbox={ctt.sandbox} />}
                  <details open={!ctt.ready}>
                    {ctt.ready && <summary className="mb-3 cursor-pointer py-2 text-xs font-semibold md:py-0 text-muted hover:text-ink">Ou registar envio manualmente (outra transportadora)</summary>}
                    <ShipmentForm storeId={storeId} orderId={o.id} />
                  </details>
                </div>
              )}
            </Card>
          )}

          <Card title="Artigos" padded={false}>
            <div className={table.wrap}>
              <table className={table.table}>
                <thead><tr>
                  <th className={table.th}>Produto</th><th className={`${table.th} text-right`}>Preço</th>
                  <th className={`${table.th} text-right`}>Qtd.</th><th className={`${table.th} text-right`}>IVA</th><th className={`${table.th} text-right`}>Total</th>
                </tr></thead>
                <tbody>
                  {o.order_items.map((i: { id: string; product_id: string; product_name: string; variant_label: string | null; sku: string; quantity: number; unit_price_cents: number; total_cents: number; tax_rate_bp: number }) => (
                    <tr key={i.id}>
                      <td data-cell="main" className={table.td}>
                        <Link href={`${base}/produtos/${i.product_id}`} className="font-semibold hover:underline">{i.product_name}</Link>
                        <span className="block text-xs text-muted">{[i.variant_label, i.sku].filter(Boolean).join(' · ')}</span>
                      </td>
                      <td data-label="Preço" className={`${table.td} tnum text-right`}>{formatPrice(i.unit_price_cents)}</td>
                      <td data-label="Quantidade" className={`${table.td} tnum text-right`}>{i.quantity}</td>
                      <td data-label="IVA" className={`${table.td} tnum text-right text-muted`}>{i.tax_rate_bp / 100}%</td>
                      <td data-cell="side" className={`${table.td} tnum text-right font-semibold`}>{formatPrice(i.total_cents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <dl className="ml-auto grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 px-4 py-4 text-sm max-md:border-t max-md:border-line sm:max-w-xs sm:px-5">
              <dt className="text-muted">Subtotal</dt><dd className="tnum text-right">{formatPrice(o.subtotal_cents)}</dd>
              {o.discount_cents > 0 && <><dt className="text-muted">Desconto {o.coupon_code && `(${o.coupon_code})`}</dt><dd className="tnum text-right text-emerald">−{formatPrice(o.discount_cents)}</dd></>}
              <dt className="text-muted">Portes {ship?.name && `· ${ship.name}`}</dt><dd className="tnum text-right">{o.shipping_cents ? formatPrice(o.shipping_cents) : 'Grátis'}</dd>
              <dt className="text-muted">IVA incluído</dt><dd className="tnum text-right text-muted">{formatPrice(o.tax_cents)}</dd>
              <dt className="border-t border-line pt-2 font-semibold">Total</dt><dd className="tnum border-t border-line pt-2 text-right font-display text-lg font-bold">{formatPrice(o.total_cents)}</dd>
              {o.gift_card_cents > 0 && <><dt className="text-muted">Cartão-oferta</dt><dd className="tnum text-right text-emerald">−{formatPrice(o.gift_card_cents)}</dd></>}
            </dl>
          </Card>

          <ReturnsCard storeId={storeId} orderId={o.id} orderStatus={o.status} payments={o.payments} />

          <Card title="Envios">
            {shipments.length === 0 ? <p className="text-sm text-muted">Ainda não foi enviada.</p> : (
              <ul className="space-y-3">
                {shipments.map((s: {
                  id: string; carrier: string; service: string | null; tracking_number: string | null; tracking_url: string | null;
                  label_path: string | null; tracking_events: TrackingEvent[] | null; status: string; shipped_at: string | null; delivered_at: string | null;
                }) => (
                  <li key={s.id} className="rounded-xl border border-line p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span>
                        <strong>{CARRIER[s.carrier]}</strong>{s.service && ` · ${s.service}`}
                        <span className="block text-xs text-muted">Enviado {formatDateTime(s.shipped_at)}{s.delivered_at && ` · entregue ${formatDateTime(s.delivered_at)}`}</span>
                      </span>
                      <span className="flex flex-wrap items-center gap-3">
                        {s.label_path && (
                          <a href={`${base}/encomendas/${o.id}/etiqueta/${s.id}`} target="_blank" rel="noopener"
                            className="inline-flex items-center gap-1 rounded-lg border border-line-strong bg-canvas px-3 py-2.5 text-xs font-semibold hover:bg-elevated md:px-2.5 md:py-1">
                            <FileText className="size-3.5" /> Etiqueta PDF
                          </a>
                        )}
                        {s.carrier === 'ctt' && s.status !== 'delivered' && s.tracking_number && (
                          <RefreshTrackingButton storeId={storeId} shipmentId={s.id} />
                        )}
                        {s.tracking_number && (s.tracking_url
                          ? <a href={s.tracking_url} target="_blank" rel="noopener" className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-brivon-blue hover:underline">{s.tracking_number} <ExternalLink className="size-3" /></a>
                          : <span className="font-mono text-xs">{s.tracking_number}</span>)}
                      </span>
                    </div>
                    {s.tracking_events && s.tracking_events.length > 0 && (
                      <ul className="mt-2 space-y-1 border-t border-elevated pt-2 text-xs text-muted">
                        {s.tracking_events.slice(-3).map((ev, idx) => (
                          <li key={idx}>{formatDateTime(ev.date)} — <span className="text-ink">{ev.status}</span>{ev.location && ` (${ev.location})`}</li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Histórico">
            <ol className="relative space-y-4 border-l border-line pl-5">
              {history.map((h: { id: string; to_status: string; created_at: string; note: string | null }) => (
                <li key={h.id} className="relative">
                  <span className="absolute top-1 -left-[25px] size-2.5 rounded-full bg-brivon-blue ring-4 ring-surface" />
                  <p className="text-sm font-semibold">{ORDER_STATUS[h.to_status].label}</p>
                  <p className="text-xs text-muted">{formatDateTime(h.created_at)}{h.note && ` · ${h.note}`}</p>
                </li>
              ))}
            </ol>
          </Card>
        </div>

        <div className="min-w-0 space-y-6">
          <Card title="Cliente">
            <Link href={`${base}/clientes/${customer?.id}`} className="font-semibold hover:underline">{customerName}</Link>
            <p className="text-sm text-muted">{o.email}</p>
            {customer?.phone && <p className="text-sm text-muted">{customer.phone}</p>}
            {o.nif && <p className="mt-2 text-sm">NIF: <span className="tnum">{o.nif}</span></p>}
            {o.customer_note && <p className="mt-3 rounded-lg bg-amber-soft p-3 text-sm text-amber">“{o.customer_note}”</p>}
          </Card>
          <Card title="Morada de entrega"><AddressBlock a={o.shipping_address as Address} /></Card>
          <Card title="Faturação"><AddressBlock a={o.billing_address as Address} /></Card>

          <Card title="Pagamento">
            {o.gift_card_cents > 0 && (
              <div className="mb-2 text-sm">
                <div className="flex items-center justify-between">
                  <strong>Cartão-oferta</strong>
                  <Badge tone="bg-emerald-soft text-emerald">Aplicado</Badge>
                </div>
                <p className="tnum mt-1">{formatPrice(o.gift_card_cents)}</p>
              </div>
            )}
            {o.payments.map((p: { id: string; method: string; status: string; amount_cents: number; refunded_cents: number; mb_entity: string | null; mb_reference: string | null; paid_at: string | null }) => (
              <div key={p.id} className="text-sm">
                <div className="flex items-center justify-between">
                  <strong>{PAYMENT_METHOD[p.method]}</strong>
                  <Badge tone={PAYMENT_STATUS[p.status].tone}>{PAYMENT_STATUS[p.status].label}</Badge>
                </div>
                <p className="tnum mt-1">{formatPrice(p.amount_cents)}{p.refunded_cents > 0 && <span className="text-red-700"> · reembolsado {formatPrice(p.refunded_cents)}</span>}</p>
                {p.mb_reference && <p className="tnum mt-1 text-muted">Entidade {p.mb_entity} · Ref. {p.mb_reference.replace(/(\d{3})(?=\d)/g, '$1 ')}</p>}
                {p.paid_at && <p className="text-xs text-muted">Pago {formatDateTime(p.paid_at)}</p>}
              </div>
            ))}
          </Card>

          <Card title="Fatura">
            {o.invoice_status === 'issued' && o.invoice_number ? (
              <a href={`${base}/encomendas/${o.id}/fatura`} target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-sm font-semibold text-brivon-blue hover:underline">
                <FileText className="size-4" />{o.invoice_number} · PDF <ExternalLink className="size-3.5" />
              </a>
            ) : invoicing ? (
              <>
                {o.invoice_status === 'pending' && <p className="text-sm text-muted">A emitir a fatura no programa de faturação…</p>}
                {o.invoice_status === 'failed' && <p className="text-sm text-red-700">A fatura não foi emitida: {invoiceError ?? 'erro desconhecido'}</p>}
                {!o.invoice_status && <p className="text-sm text-muted">{paid ? 'A fatura ainda não foi emitida.' : 'A fatura-recibo é emitida automaticamente quando o pagamento for confirmado.'}</p>}
                {paid && o.invoice_status !== 'pending' && (
                  <IssueInvoiceButton storeId={storeId} orderId={o.id} label={o.invoice_status === 'failed' ? 'Tentar de novo' : 'Emitir fatura agora'} />
                )}
              </>
            ) : (
              <p className="text-sm text-muted">
                Emita a fatura desta venda no seu programa de faturação certificado, até 5 dias úteis depois da venda.{' '}
                <Link href={`${base}/definicoes#integracoes`} className="font-semibold text-brivon-blue hover:underline">Ligue o Moloni ou o InvoiceXpress</Link> para as faturas saírem sozinhas.
              </p>
            )}
          </Card>

          <Card><StaffNoteForm storeId={storeId} orderId={o.id} note={(staffNote as string | null) ?? ''} /></Card>
        </div>
      </div>
    </div>
  );
}
