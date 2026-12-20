import { formatPrice } from '@/lib/format';
import { publicClient } from '@/lib/supabase';
import { storeTheme, type StoreSettings } from '@/lib/verticals';
import { ReturnRequestForm } from './return-request';

type Data = {
  status: string; return_days: number; delivered_at: string | null;
  items: { id: string; name: string; label: string | null; quantity: number; returnable: number }[];
  returns: { id: string; status: string; staff_reply: string | null; created_at: string;
    items: { quantity: number; name: string; label: string | null }[] }[];
  refunds: { id: string; amount_cents: number; status: string; completed_at: string | null; credit_note_number?: string | null; credit_note_status?: string | null }[];
};

const STATUS: Record<string, string> = {
  requested: 'Pedido enviado: a loja vai responder em breve.',
  approved: 'Aprovada: envie os artigos para a loja (instruções no e-mail).',
  rejected: 'A loja não aceitou o pedido.',
  received: 'A loja recebeu os artigos: o reembolso segue em breve.',
  refunded: 'Reembolsada.',
  cancelled: 'Cancelada.',
};
const day = new Intl.DateTimeFormat('pt-PT', { day: 'numeric', month: 'long', timeZone: 'Europe/Lisbon' });

/**
 * Devoluções e reembolsos de uma encomenda, para o cliente: estado dos pedidos, reembolsos
 * feitos e o formulário de pedido (só dentro do prazo, depois da entrega).
 * Autorizado pelo token da encomenda (serve convidados e clientes com conta).
 */
export async function OrderReturns({ slug, settings, orderId, token, wrap }: {
  slug: string; settings: StoreSettings; orderId: string; token: string;
  /** Moldura da página (o Panel da conta ou a secção da página pública). */
  wrap: (children: React.ReactNode) => React.ReactNode;
}) {
  const db = publicClient();
  if (!db) return null;
  const { data } = await db.rpc('order_returns', { p_order_id: orderId, p_token: token });
  const d = data as Data | null;
  if (!d) return null;

  const refunds = d.refunds.filter((f) => f.status === 'succeeded');
  const deadline = d.delivered_at ? new Date(new Date(d.delivered_at).getTime() + d.return_days * 86_400_000) : null;
  const open = d.returns.some((r) => ['requested', 'approved', 'received'].includes(r.status));
  const canRequest = d.status === 'delivered' && deadline && deadline > new Date() && !open && d.items.some((i) => i.returnable > 0);
  if (!canRequest && d.returns.length === 0 && refunds.length === 0) return null;

  return wrap(
    <div className="space-y-4">
      {d.returns.map((r) => (
        <div key={r.id} className="rounded-lg bg-elevated p-4 text-sm">
          <p className="font-semibold">Devolução pedida a {day.format(new Date(r.created_at))}</p>
          <p className="mt-1">{STATUS[r.status] ?? r.status}</p>
          <p className="mt-1 text-muted">{r.items.map((i) => `${i.quantity} × ${i.name}${i.label ? ` (${i.label})` : ''}`).join(', ')}</p>
          {r.staff_reply && <p className="mt-2 text-muted">Mensagem da loja: “{r.staff_reply}”</p>}
        </div>
      ))}
      {refunds.map((f) => (
        <p key={f.id} className="rounded-lg bg-emerald-soft p-4 text-sm text-emerald">
          Reembolso de <strong className="tnum">{formatPrice(f.amount_cents)}</strong>{f.completed_at && ` feito a ${day.format(new Date(f.completed_at))}`}, pelo mesmo meio de pagamento.
          {f.credit_note_status === 'issued' && f.credit_note_number && (
            <> · <a href={`/${slug}/encomenda/${orderId}/nota-credito/${f.id}?t=${token}`} target="_blank" rel="noopener" className="font-semibold underline">
              Nota de crédito {f.credit_note_number} (PDF)
            </a></>
          )}
        </p>
      ))}
      {canRequest && (
        <ReturnRequestForm slug={slug} orderId={orderId} token={token} items={d.items}
          deadline={day.format(deadline)} perishable={storeTheme(settings).vertical.returns === 'perishable'} />
      )}
    </div>,
  );
}
