import { MiniSubmit } from '@/components/form-ui';
import { Badge, Card, PageHeader } from '@/components/painel/ui';
import { formatPrice } from '@/lib/format';
import { formatDate, requirePermission } from '@/lib/painel';
import { deleteRate, deleteTaxOverride, toggleRate, toggleZone } from './actions';
import { RateForm, TaxOverrideForm, TaxSettingsForm } from './forms';

type Rate = {
  id: string; name: string; carrier: string; price_cents: number; free_over_cents: number | null; min_days: number | null;
  max_days: number | null; max_weight_g: number | null; is_active: boolean; is_pickup: boolean; deleted_at: string | null;
};
type Zone = { id: string; name: string; regions: string[]; is_active: boolean; shipping_rates: Rate[] };

const CLASS: Record<string, string> = { normal: 'Normal', intermediate: 'Intermédia', reduced: 'Reduzida', exempt: 'Isento' };

function regionsLabel(regions: string[]) {
  if (regions.includes('*')) return 'Todos os restantes países';
  if (regions.length > 4) return `${regions.length} países`;
  return regions.map((r) => (r === 'PT' ? 'Continente' : r === 'PT-30' ? 'Madeira' : r === 'PT-20' ? 'Açores' : r)).join(', ');
}

export default async function ShippingPage({ params }: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await params;
  const { db, store } = await requirePermission(storeId, 'store');
  const [{ data: zones }, { data: overrides }, ...rates] = await Promise.all([
    db.from('shipping_zones')
      .select('id, name, regions, is_active, shipping_rates (id, name, carrier, price_cents, free_over_cents, min_days, max_days, max_weight_g, is_active, is_pickup, deleted_at)')
      .eq('store_id', storeId).is('deleted_at', null).order('position'),
    db.from('tax_rates').select('id, region, tax_class, rate_bp, valid_from').eq('store_id', storeId).is('deleted_at', null).order('region'),
    ...(['normal', 'intermediate', 'reduced'] as const).map((c) =>
      db.rpc('resolve_tax_rate', { p_store_id: storeId, p_region: store.tax_region, p_class: c })),
  ]);

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Envios e IVA" subtitle="Tarifas por zona (Continente, ilhas, UE e resto do mundo) e regras de IVA." />

      <Card title="IVA" className="mb-6">
        <div className="grid gap-6 lg:grid-cols-2">
          <TaxSettingsForm storeId={storeId} region={store.tax_region} oss={store.oss_enabled} />
          <div className="rounded-xl bg-canvas p-4 text-sm">
            <p className="font-semibold">Taxas aplicadas às suas vendas em Portugal</p>
            <ul className="mt-2 space-y-1">
              {['Normal', 'Intermédia', 'Reduzida'].map((l, i) => (
                <li key={l} className="flex justify-between"><span>{l}</span><span className="tnum font-semibold">{((rates[i].data as number) ?? 0) / 100}%</span></li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-muted">
              Fora da UE: 0% (exportação). UE com OSS: taxa do país do cliente. Confirme sempre o enquadramento com o seu contabilista.
            </p>
          </div>
        </div>
        <details className="mt-6 rounded-xl border border-line p-4">
          <summary className="-my-3 cursor-pointer py-3 text-sm font-semibold">Taxas próprias da loja ({overrides?.length ?? 0})</summary>
          <p className="mt-2 mb-3 text-xs text-muted">Para OSS com produtos de taxa reduzida noutros países, ou mudanças de taxa ainda não refletidas na plataforma.</p>
          {(overrides ?? []).length > 0 && (
            <ul className="mb-4 divide-y divide-elevated text-sm">
              {overrides!.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 py-2">
                  <span>{t.region} · {CLASS[t.tax_class]} · <strong className="tnum">{t.rate_bp / 100}%</strong> <span className="text-muted">desde {formatDate(t.valid_from)}</span></span>
                  <form action={deleteTaxOverride.bind(null, storeId, t.id)}><MiniSubmit variant="danger">Remover</MiniSubmit></form>
                </li>
              ))}
            </ul>
          )}
          <TaxOverrideForm storeId={storeId} />
        </details>
      </Card>

      <h2 className="mb-3 font-display text-lg font-semibold">Zonas de envio</h2>
      <div className="space-y-4">
        {((zones ?? []) as Zone[]).map((z) => {
          const zoneRates = z.shipping_rates.filter((r) => !r.deleted_at);
          return (
            <Card key={z.id}
              title={<span className="flex items-center gap-2">{z.name} {!z.is_active && <Badge>Desativada</Badge>}</span>}
              action={<form action={toggleZone.bind(null, storeId, z.id, !z.is_active)}><MiniSubmit>{z.is_active ? 'Desativar zona' : 'Ativar zona'}</MiniSubmit></form>}>
              <p className="-mt-2 mb-4 text-xs text-muted">{regionsLabel(z.regions)}</p>
              {zoneRates.length === 0 ? (
                <p className="mb-4 rounded-lg bg-amber-soft px-3 py-2 text-sm text-amber">Sem tarifas: os clientes desta zona ainda não conseguem encomendar.</p>
              ) : (
                <ul className="mb-4 divide-y divide-elevated rounded-xl border border-line">
                  {zoneRates.map((r) => (
                    <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                      <span>
                        <strong>{r.name}</strong> {!r.is_active && <Badge>Inativa</Badge>}
                        <span className="block text-xs text-muted">
                          {r.carrier.toUpperCase()}{r.min_days ? ` · ${r.min_days}${r.max_days && r.max_days !== r.min_days ? `–${r.max_days}` : ''} dia(s)` : ''}
                          {r.max_weight_g ? ` · até ${r.max_weight_g / 1000} kg` : ''}
                        </span>
                      </span>
                      <span className="flex flex-wrap items-center gap-2 max-sm:w-full sm:gap-3">
                        <span className="tnum max-xs:basis-full max-sm:flex-1 sm:text-right">
                          <strong>{r.price_cents ? formatPrice(r.price_cents) : 'Grátis'}</strong>
                          {r.free_over_cents != null && <span className="block text-xs text-emerald">grátis acima de {formatPrice(r.free_over_cents)}</span>}
                        </span>
                        <form action={toggleRate.bind(null, storeId, r.id, !r.is_active)}><MiniSubmit>{r.is_active ? 'Desativar' : 'Ativar'}</MiniSubmit></form>
                        <form action={deleteRate.bind(null, storeId, r.id)}><MiniSubmit variant="danger">Apagar</MiniSubmit></form>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <details>
                <summary className="cursor-pointer py-2.5 text-sm font-semibold text-brivon-blue md:py-0">+ Nova tarifa nesta zona</summary>
                <div className="mt-3"><RateForm storeId={storeId} zoneId={z.id} /></div>
              </details>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
