import { MiniSubmit } from '@/components/form-ui';
import { Badge, Card, EmptyState, PageHeader, table } from '@/components/painel/ui';
import { UpgradeNote } from '@/components/painel/upgrade-note';
import { formatPrice } from '@/lib/format';
import { can, formatDate, requirePermission } from '@/lib/painel';
import { hasFeature } from '@/lib/plans';
import { deleteCoupon, toggleCoupon, toggleGiftCard } from './actions';
import { CouponForm, GiftCardForm } from './coupon-form';

type Coupon = {
  id: string; code: string; title: string | null; is_automatic: boolean; type: string; value: number;
  min_subtotal_cents: number; starts_at: string | null; ends_at: string | null;
  max_uses: number | null; uses_count: number; is_active: boolean;
};

type GiftCard = {
  id: string; code: string; initial_cents: number; balance_cents: number;
  recipient_email: string | null; recipient_name: string | null;
  expires_at: string | null; is_active: boolean; created_at: string;
};

function describe(c: Coupon) {
  if (c.type === 'percent') return `${(c.value / 100).toLocaleString('pt-PT')}% de desconto`;
  if (c.type === 'fixed') return `${formatPrice(c.value)} de desconto`;
  return 'Portes grátis';
}

function state(c: Coupon): { label: string; tone: string } {
  const now = new Date().toISOString();
  if (!c.is_active) return { label: 'Desativado', tone: 'bg-elevated text-muted' };
  if (c.ends_at && c.ends_at < now) return { label: 'Expirado', tone: 'bg-elevated text-muted' };
  if (c.starts_at && c.starts_at > now) return { label: 'Agendado', tone: 'bg-sky-50 text-sky-700' };
  if (c.max_uses && c.uses_count >= c.max_uses) return { label: 'Esgotado', tone: 'bg-amber-soft text-amber' };
  return { label: 'Ativo', tone: 'bg-emerald-soft text-emerald' };
}

function cardState(g: GiftCard): { label: string; tone: string } {
  const now = new Date().toISOString();
  if (!g.is_active) return { label: 'Desativado', tone: 'bg-elevated text-muted' };
  if (g.expires_at && g.expires_at < now) return { label: 'Expirado', tone: 'bg-elevated text-muted' };
  if (g.balance_cents <= 0) return { label: 'Utilizado', tone: 'bg-elevated text-muted' };
  return { label: 'Ativo', tone: 'bg-emerald-soft text-emerald' };
}

export default async function PromotionsPage({ params }: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await params;
  const { db, role } = await requirePermission(storeId, 'orders');
  const manage = can(role, 'store');
  const [{ data: couponsData }, { data: cardsData }] = await Promise.all([
    db.from('coupons')
      .select('id, code, title, is_automatic, type, value, min_subtotal_cents, starts_at, ends_at, max_uses, uses_count, is_active')
      .eq('store_id', storeId).is('deleted_at', null).order('created_at', { ascending: false }),
    db.from('gift_cards')
      .select('id, code, initial_cents, balance_cents, recipient_email, recipient_name, expires_at, is_active, created_at')
      .eq('store_id', storeId).is('deleted_at', null).order('created_at', { ascending: false }).limit(100),
  ]);
  const coupons = (couponsData ?? []) as Coupon[];
  const cards = (cardsData ?? []) as GiftCard[];

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader title="Promoções e cartões-oferta" subtitle="Cupões com código, descontos automáticos no cesto e cartões-oferta." />

      {manage && <Card title="Nova promoção ou cupão"><CouponForm storeId={storeId} /></Card>}

      <Card title={`Promoções e cupões (${coupons.length})`} padded={false}>
        {coupons.length === 0 ? <div className="p-5"><EmptyState title="Ainda não há promoções ou cupões" /></div> : (
          <div className={table.wrap}>
            <table className={table.table}>
              <thead><tr>
                <th className={table.th}>Promoção</th><th className={table.th}>Desconto</th><th className={table.th}>Condições</th>
                <th className={`${table.th} text-right`}>Usos</th><th className={table.th}>Estado</th>{manage && <th className={table.th} />}
              </tr></thead>
              <tbody>
                {coupons.map((c) => {
                  const s = state(c);
                  return (
                    <tr key={c.id} className={table.row}>
                      <td data-cell="main" className={table.td}>
                        {c.is_automatic ? (
                          <div>
                            <span className="font-semibold">{c.title ?? c.code}</span>
                            <span className="ml-2 rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700">Automático</span>
                          </div>
                        ) : (
                          <span className="rounded-md bg-elevated px-2 py-1 font-mono text-xs font-bold">{c.code}</span>
                        )}
                      </td>
                      <td data-label="Desconto" className={table.td}>{describe(c)}</td>
                      <td data-label="Condições" className={`${table.td} text-xs text-muted`}>
                        <span>{c.min_subtotal_cents > 0 && <>Mín. {formatPrice(c.min_subtotal_cents)}<br /></>}
                        {(c.starts_at || c.ends_at) ? `${c.starts_at ? formatDate(c.starts_at) : '…'} → ${c.ends_at ? formatDate(c.ends_at) : '…'}` : 'Sem prazo'}</span>
                      </td>
                      <td data-label="Usos" className={`${table.td} tnum text-right`}><span>{c.uses_count}{c.max_uses ? ` / ${c.max_uses}` : ''}</span></td>
                      <td data-cell="side" className={table.td}><Badge tone={s.tone}>{s.label}</Badge></td>
                      {manage && (
                        <td data-cell="actions" className={`${table.td} text-right`}>
                          <div className="flex justify-end gap-2">
                            <form action={toggleCoupon.bind(null, storeId, c.id, !c.is_active)}><MiniSubmit>{c.is_active ? 'Desativar' : 'Ativar'}</MiniSubmit></form>
                            <form action={deleteCoupon.bind(null, storeId, c.id)}><MiniSubmit variant="danger">Apagar</MiniSubmit></form>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {manage && (
        <Card title="Emitir cartão-oferta">
          {(await hasFeature(storeId, 'gift_cards')) ? <GiftCardForm storeId={storeId} /> : <UpgradeNote storeId={storeId} feature="gift_cards" />}
        </Card>
      )}

      <Card title={`Cartões-oferta (${cards.length})`} padded={false}>
        {cards.length === 0 ? <div className="p-5"><EmptyState title="Ainda não há cartões-oferta emitidos" /></div> : (
          <div className={table.wrap}>
            <table className={table.table}>
              <thead><tr>
                <th className={table.th}>Código</th><th className={table.th}>Destinatário</th>
                <th className={`${table.th} text-right`}>Saldo</th><th className={table.th}>Validade</th>
                <th className={table.th}>Estado</th>{manage && <th className={table.th} />}
              </tr></thead>
              <tbody>
                {cards.map((g) => {
                  const s = cardState(g);
                  return (
                    <tr key={g.id} className={table.row}>
                      <td data-cell="main" className={table.td}><span className="rounded-md bg-elevated px-2 py-1 font-mono text-xs font-bold">{g.code}</span></td>
                      <td data-label="Destinatário" className={table.td}>
                        {g.recipient_name || g.recipient_email ? (
                          <div>
                            {g.recipient_name && <span className="block font-medium">{g.recipient_name}</span>}
                            {g.recipient_email && <span className="block text-xs text-muted">{g.recipient_email}</span>}
                          </div>
                        ) : <span className="text-muted">—</span>}
                      </td>
                      <td data-label="Saldo" className={`${table.td} tnum text-right`}>
                        <span><strong>{formatPrice(g.balance_cents)}</strong>
                        <span className="block text-xs text-muted">de {formatPrice(g.initial_cents)}</span></span>
                      </td>
                      <td data-label="Validade" className={`${table.td} text-xs text-muted`}>{g.expires_at ? formatDate(g.expires_at) : 'Sem prazo'}</td>
                      <td data-cell="side" className={table.td}><Badge tone={s.tone}>{s.label}</Badge></td>
                      {manage && (
                        <td data-cell="actions" className={`${table.td} text-right`}>
                          <form action={toggleGiftCard.bind(null, storeId, g.id, !g.is_active)}>
                            <MiniSubmit>{g.is_active ? 'Desativar' : 'Ativar'}</MiniSubmit>
                          </form>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
