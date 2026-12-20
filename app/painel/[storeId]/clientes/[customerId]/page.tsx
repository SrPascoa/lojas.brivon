import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Badge, Card, LinkButton, PageHeader, table } from '@/components/painel/ui';
import { formatPrice } from '@/lib/format';
import { formatDate, formatDateTime, ORDER_STATUS, orderNumber, requirePermission, UUID_RE } from '@/lib/painel';

const CONSENT: Record<string, string> = {
  newsletter: 'Newsletter', cookies_analytics: 'Cookies de análise', cookies_marketing: 'Cookies de marketing', terms: 'Termos', privacy: 'Privacidade',
};
const REGION: Record<string, string> = { PT: 'Portugal Continental', 'PT-30': 'Madeira', 'PT-20': 'Açores' };

type Address = {
  id: string; first_name: string; last_name: string; line1: string; line2: string | null; postal_code: string; city: string;
  country_code: string; region: string; is_default_shipping: boolean; deleted_at: string | null;
};

export default async function CustomerPage({ params }: { params: Promise<{ storeId: string; customerId: string }> }) {
  const { storeId, customerId } = await params;
  if (!UUID_RE.test(customerId)) notFound();
  const { db } = await requirePermission(storeId, 'orders');
  const base = `/painel/${storeId}`;

  const { data: c } = await db.from('customers')
    .select('id, first_name, last_name, email, phone, nif, created_at, user_id, addresses (id, first_name, last_name, line1, line2, postal_code, city, country_code, region, is_default_shipping, deleted_at)')
    .eq('id', customerId).eq('store_id', storeId).maybeSingle();
  if (!c) notFound();
  const [{ data: orders }, { data: stats }, { data: consents }] = await Promise.all([
    db.from('orders').select('id, number, status, total_cents, placed_at').eq('customer_id', customerId).is('deleted_at', null).order('placed_at', { ascending: false }),
    db.from('customer_stats').select('*').eq('customer_id', customerId).maybeSingle(),
    c.user_id
      ? db.from('consents').select('type, granted, created_at').eq('store_id', storeId).eq('user_id', c.user_id).order('created_at', { ascending: false })
      : Promise.resolve({ data: [] as { type: string; granted: boolean; created_at: string }[] }),
  ]);
  const latestConsent = new Map<string, { granted: boolean }>();
  for (const k of consents ?? []) if (!latestConsent.has(k.type)) latestConsent.set(k.type, k);
  const name = [c.first_name, c.last_name].filter(Boolean).join(' ') || c.email;
  const avg = stats?.orders ? Math.round(stats.spent_cents / stats.orders) : 0;

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title={name} subtitle={`Cliente desde ${formatDate(c.created_at)}${c.user_id ? ' · com conta' : ' · compra como convidado'}`}
        actions={<LinkButton href={`${base}/clientes`} variant="secondary">← Clientes</LinkButton>} />
      <div className="mb-6 grid grid-cols-2 gap-3 max-sm:*:first:col-span-2 sm:grid-cols-3 sm:gap-4">
        {[['Encomendas', String(stats?.orders ?? 0)], ['Total gasto', formatPrice(stats?.spent_cents ?? 0)], ['Ticket médio', formatPrice(avg)]].map(([l, v]) => (
          <div key={l} className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
            <p className="text-sm text-muted">{l}</p><p className="tnum font-display text-xl font-bold sm:text-2xl">{v}</p>
          </div>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <Card title="Encomendas" padded={false}>
          <div className={table.wrap}>
            <table className={table.table}>
              <thead><tr><th className={table.th}>Encomenda</th><th className={table.th}>Data</th><th className={`${table.th} text-right`}>Total</th><th className={table.th}>Estado</th></tr></thead>
              <tbody>
                {(orders ?? []).map((o) => (
                  <tr key={o.id} className={table.row}>
                    <td data-cell="main" className={table.td}><Link href={`${base}/encomendas/${o.id}`} className="font-semibold hover:underline">{orderNumber(o.number)}</Link></td>
                    <td data-label="Data" className={`${table.td} text-muted`}>{formatDateTime(o.placed_at)}</td>
                    <td data-label="Total" className={`${table.td} tnum text-right`}>{formatPrice(o.total_cents)}</td>
                    <td data-cell="side" className={table.td}><Badge tone={ORDER_STATUS[o.status].tone}>{ORDER_STATUS[o.status].label}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <div className="space-y-6">
          <Card title="Contacto">
            <dl className="grid gap-2 text-sm">
              <div><dt className="text-muted">E-mail</dt><dd><a href={`mailto:${c.email}`} className="hover:underline">{c.email}</a></dd></div>
              {c.phone && <div><dt className="text-muted">Telemóvel</dt><dd className="tnum">{c.phone}</dd></div>}
              {c.nif && <div><dt className="text-muted">NIF</dt><dd className="tnum">{c.nif}</dd></div>}
            </dl>
          </Card>
          <Card title="Moradas">
            {((c.addresses ?? []) as Address[]).filter((a) => !a.deleted_at).map((a) => (
              <address key={a.id} className="mb-3 text-sm not-italic last:mb-0">
                <strong>{a.first_name} {a.last_name}</strong> {a.is_default_shipping && <Badge>Principal</Badge>}<br />
                {a.line1}{a.line2 && `, ${a.line2}`}<br />{a.postal_code} {a.city}
                <span className="text-muted"> · {REGION[a.region] ?? a.country_code}</span>
              </address>
            ))}
          </Card>
          <Card title="Consentimentos (RGPD)">
            {latestConsent.size === 0 ? <p className="text-sm text-muted">Sem registos.</p> : (
              <ul className="space-y-1.5 text-sm">
                {[...latestConsent].map(([type, k]) => (
                  <li key={type} className="flex justify-between gap-2">
                    <span>{CONSENT[type]}</span>
                    <Badge tone={k.granted ? 'bg-emerald-soft text-emerald' : 'bg-elevated text-muted'}>{k.granted ? 'Aceite' : 'Recusado'}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
