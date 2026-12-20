import Link from 'next/link';
import { HBars } from '@/components/painel/charts';
import { Card, EmptyState, PageHeader } from '@/components/painel/ui';
import { UpgradeNote } from '@/components/painel/upgrade-note';
import { requirePermission } from '@/lib/painel';
import { hasFeature } from '@/lib/plans';
import { MarketingForm } from './marketing-form';

const SOURCE: Record<string, string> = {
  instagram: 'Instagram', facebook: 'Facebook', google: 'Google', newsletter: 'Newsletter', direto: 'Direto',
};

export default async function MarketingPage({ params }: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await params;
  const { db, store } = await requirePermission(storeId, 'store');
  const since = new Date(Date.now() - 30 * 86400000).toISOString();
  const [{ data: orders }, { count: subscribers }] = await Promise.all([
    db.from('orders').select('utm, total_cents, status').eq('store_id', storeId).is('deleted_at', null)
      .gte('placed_at', since).in('status', ['paid', 'processing', 'shipped', 'delivered']),
    db.from('consents').select('id', { count: 'exact', head: true }).eq('store_id', storeId).eq('type', 'newsletter').eq('granted', true),
  ]);

  const bySource = new Map<string, number>();
  for (const o of orders ?? []) {
    const src = String((o.utm as Record<string, unknown>)?.source ?? 'direto');
    bySource.set(src, (bySource.get(src) ?? 0) + o.total_cents);
  }
  const sources = [...bySource].sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ label: SOURCE[k] ?? k, value: v }));

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Marketing" subtitle="Textos da loja, medição de campanhas e origem das vendas." />
      <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <Card title="Loja e medição" action={<Link className="text-sm font-semibold text-brivon-blue" href={`/painel/${storeId}/definicoes#banners`}>Editar banners</Link>}>
          <MarketingForm storeId={storeId} settings={store.settings}
            pixelsLocked={(await hasFeature(storeId, 'marketing_pixels')) ? undefined : <UpgradeNote storeId={storeId} feature="marketing_pixels" />} />
        </Card>
        <div className="space-y-6">
          <Card title="Vendas por origem" action={<span className="text-xs text-muted">30 dias</span>}>
            {sources.length === 0 ? <EmptyState title="Sem vendas no período" /> : <HBars rows={sources} />}
            <p className="mt-3 text-xs text-muted">Origem guardada a partir dos parâmetros UTM do link por onde o cliente chegou.</p>
          </Card>
          <Card title="Newsletter">
            <p className="tnum font-display text-3xl font-bold">{subscribers ?? 0}</p>
            <p className="text-sm text-muted">subscritores com consentimento (double opt-in)</p>
          </Card>
        </div>
      </div>
    </div>
  );
}
