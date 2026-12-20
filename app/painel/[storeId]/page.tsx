import {
  AlertTriangle, ArrowRight, BarChart3, CreditCard, Package, PackagePlus, ShoppingBag, ShoppingCart, Sparkles,
  Star, TicketPercent, Users, Wallet,
} from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { HBars, SalesChart, Sparkline } from '@/components/painel/charts';
import { Badge, Card, Delta, EmptyState, LinkButton, Tabs, table } from '@/components/painel/ui';
import { formatPrice } from '@/lib/format';
import { can, formatDateTime, getStoreContext, optionsLabel, ORDER_STATUS, orderNumber } from '@/lib/painel';
import { assetUrl } from '@/lib/supabase';

type Dashboard = {
  days: number;
  revenue: number; revenue_prev: number;
  orders: number; orders_prev: number;
  customers: number; customers_prev: number;
  daily: { day: string; revenue: number; orders: number }[];
  by_category: { name: string; revenue: number }[];
  top_products: { product_id: string; name: string; quantity: number; revenue: number; image: string | null }[];
  to_handle: number; pending_payment: number; pending_reviews: number;
  low_stock: { id: string; product_id: string; name: string; sku: string; options: Record<string, string>; available: number }[];
  recent_orders: { id: string; number: number; status: string; total_cents: number; placed_at: string; customer: string; product: string | null; lines: number }[];
};

const PERIODS = [7, 30, 90];

export default async function DashboardPage({ params, searchParams }: {
  params: Promise<{ storeId: string }>; searchParams: Promise<{ periodo?: string }>;
}) {
  const { storeId } = await params;
  const { periodo } = await searchParams;
  const days = PERIODS.includes(Number(periodo)) ? Number(periodo) : 30;
  const { store, role, db } = await getStoreContext(storeId);
  const base = `/painel/${storeId}`;
  const sales = can(role, 'orders');

  const { data } = await db.rpc('store_dashboard', { p_store_id: storeId, p_days: days }, { get: true });
  const d = data as Dashboard;
  const avg = d.orders ? Math.round(d.revenue / d.orders) : 0;
  const avgPrev = d.orders_prev ? Math.round(d.revenue_prev / d.orders_prev) : 0;
  const daily = d.daily ?? [];

  const kpis = [
    { label: 'Vendas', value: formatPrice(d.revenue), cur: d.revenue, prev: d.revenue_prev, icon: ShoppingBag,
      tone: 'from-orange-50 to-amber-50', chip: 'bg-brivon-orange', spark: daily.map((p) => p.revenue), color: '#e8590c' },
    { label: 'Encomendas', value: d.orders.toLocaleString('pt-PT'), cur: d.orders, prev: d.orders_prev, icon: Package,
      tone: 'from-violet-50 to-indigo-50', chip: 'bg-violet-600', spark: daily.map((p) => p.orders), color: '#7c3aed' },
    { label: 'Clientes', value: d.customers.toLocaleString('pt-PT'), cur: d.customers, prev: d.customers_prev, icon: Users,
      tone: 'from-emerald-50 to-teal-50', chip: 'bg-emerald', spark: [], color: '#047857' },
    { label: 'Ticket médio', value: formatPrice(avg), cur: avg, prev: avgPrev, icon: BarChart3,
      tone: 'from-sky-50 to-blue-50', chip: 'bg-brivon-blue', spark: [], color: '#0078d8' },
  ];

  return (
    <div className="mx-auto grid max-w-[1400px] gap-6 xl:grid-cols-[1fr_340px]">
      <div className="min-w-0 space-y-6">
        {/* Destaque */}
        <section className="relative overflow-hidden rounded-3xl bg-[linear-gradient(120deg,#f09018_0%,#e8590c_38%,#6d28d9_70%,#0078d8_100%)] p-5 text-white sm:p-8">
          <div className="relative z-10 max-w-md">
            <Badge tone="bg-white/20 text-white">{store.status === 'active' ? 'Loja publicada' : 'Em preparação'}</Badge>
            <h1 className="mt-3 font-display text-[clamp(1.5rem,7.5vw,1.875rem)] font-bold leading-tight sm:text-4xl">
              A sua loja,<br />o seu sucesso
            </h1>
            <p className="mt-2 text-sm text-white/85">
              {sales && d.to_handle > 0
                ? `Tem ${d.to_handle} ${d.to_handle === 1 ? 'encomenda' : 'encomendas'} à espera de preparação.`
                : 'Acompanhe vendas, stock e clientes num só lugar.'}
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              {sales && d.to_handle > 0 ? (
                <LinkButton href={`${base}/encomendas?estado=por-tratar`} variant="secondary" className="border-0">
                  Tratar encomendas <ArrowRight className="size-4" />
                </LinkButton>
              ) : can(role, 'catalog') ? (
                <LinkButton href={`${base}/produtos/novo`} variant="secondary" className="border-0">
                  Adicionar produto <ArrowRight className="size-4" />
                </LinkButton>
              ) : null}
              <LinkButton href={`/${store.slug}`} target="_blank" variant="ghost" className="bg-white/15 text-white hover:bg-white/25">
                Ver a loja
              </LinkButton>
            </div>
          </div>
          <div aria-hidden className="pointer-events-none absolute -top-6 right-4 hidden sm:block">
            <div className="relative size-64">
              <div className="absolute inset-6 rounded-full bg-white/10 blur-2xl" />
              <ShoppingCart className="absolute top-16 left-6 size-32 rotate-[-8deg] text-white/90 drop-shadow-xl" strokeWidth={1.25} />
              <span className="absolute top-14 right-6 flex size-16 rotate-12 items-center justify-center rounded-2xl bg-white text-2xl font-black text-brivon-orange shadow-xl">%</span>
              <Sparkles className="absolute top-8 left-10 size-7 text-amber-200" />
              <CreditCard className="absolute right-12 bottom-6 size-12 -rotate-12 text-white/80" strokeWidth={1.5} />
            </div>
          </div>
        </section>

        {sales && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-lg font-semibold">Resumo</h2>
              <Tabs items={PERIODS.map((p) => ({ href: `${base}?periodo=${p}`, label: `${p} dias`, active: p === days }))} />
            </div>

            {/* Indicadores */}
            <div className="grid grid-cols-2 gap-3 sm:gap-4 2xl:grid-cols-4">
              {kpis.map((k) => (
                <div key={k.label} className={`rounded-2xl border border-line bg-gradient-to-br ${k.tone} p-3.5 sm:p-5`}>
                  <div className="flex items-start justify-between">
                    <span className={`flex size-10 items-center justify-center rounded-xl text-white ${k.chip}`}>
                      <k.icon className="size-5" aria-hidden />
                    </span>
                    <Sparkline values={k.spark} color={k.color} />
                  </div>
                  <p className="mt-3 text-sm text-muted sm:mt-4">{k.label}</p>
                  <p className="tnum font-display text-[clamp(1.0625rem,5.4vw,1.5rem)] font-bold">{k.value}</p>
                  <div className="mt-1"><Delta current={k.cur} previous={k.prev} /></div>
                </div>
              ))}
            </div>

            {/* Gráficos */}
            <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
              <Card title="Vendas" action={<span className="text-xs text-muted">últimos {days} dias</span>}>
                <p className="tnum font-display text-3xl font-bold">{formatPrice(d.revenue)}</p>
                <div className="mb-3"><Delta current={d.revenue} previous={d.revenue_prev} /></div>
                {d.revenue > 0 ? <SalesChart data={daily} /> : <EmptyState title="Ainda sem vendas neste período" />}
              </Card>
              <Card title="Vendas por categoria" action={<Link href={`${base}/financas`} className="text-xs font-semibold text-brivon-blue hover:underline">Finanças →</Link>}>
                {d.by_category.length
                  ? <HBars rows={d.by_category.map((c) => ({ label: c.name, value: c.revenue }))} />
                  : <EmptyState title="Sem dados" />}
              </Card>
            </div>

            {/* Encomendas recentes */}
            <Card title="Encomendas recentes" padded={false}
              action={<Link href={`${base}/encomendas`} className="text-xs font-semibold text-brivon-blue hover:underline">Ver todas →</Link>}>
              {d.recent_orders.length === 0 ? <div className="p-5"><EmptyState title="Ainda não há encomendas" /></div> : (
                <div className={table.wrap}>
                  <table className={table.table}>
                    <thead><tr>
                      <th className={table.th}>Encomenda</th><th className={table.th}>Produto</th><th className={table.th}>Cliente</th>
                      <th className={table.th}>Data</th><th className={`${table.th} text-right`}>Total</th><th className={table.th}>Estado</th>
                    </tr></thead>
                    <tbody>
                      {d.recent_orders.map((o) => (
                        <tr key={o.id} className={table.row}>
                          <td data-cell="main" className={table.td}><Link href={`${base}/encomendas/${o.id}`} className="font-semibold hover:underline">{orderNumber(o.number)}</Link></td>
                          <td data-label="Produto" className={table.td}><span>{o.product}{o.lines > 1 && <span className="text-muted"> +{o.lines - 1}</span>}</span></td>
                          <td data-label="Cliente" className={table.td}>{o.customer}</td>
                          <td data-label="Data" className={`${table.td} text-muted`}>{formatDateTime(o.placed_at)}</td>
                          <td data-label="Total" className={`${table.td} tnum text-right font-semibold`}>{formatPrice(o.total_cents)}</td>
                          <td data-cell="side" className={table.td}><Badge tone={ORDER_STATUS[o.status].tone}>{ORDER_STATUS[o.status].label}</Badge></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </>
        )}

        {!sales && (
          <Card title="Produtos">
            <p className="text-sm text-muted">Como gestor de catálogo, aqui vê o que precisa de atenção no catálogo e no stock.</p>
            <div className="mt-4 flex gap-2">
              <LinkButton href={`${base}/produtos`}>Ver produtos</LinkButton>
              <LinkButton href={`${base}/produtos/novo`} variant="secondary">Novo produto</LinkButton>
            </div>
          </Card>
        )}
      </div>

      {/* Coluna lateral */}
      <aside className="min-w-0 space-y-6">
        <Card title="Precisa de atenção">
          <ul className="space-y-1">
            {sales && (
              <>
                <AttentionItem href={`${base}/encomendas?estado=por-tratar`} icon={ShoppingCart} tone="bg-sky-50 text-brivon-blue"
                  label="Encomendas por preparar" value={d.to_handle} />
                <AttentionItem href={`${base}/encomendas?estado=pending`} icon={Wallet} tone="bg-amber-soft text-amber"
                  label="À espera de pagamento" value={d.pending_payment} />
              </>
            )}
            {can(role, 'catalog') && (
              <>
                <AttentionItem href={`${base}/avaliacoes`} icon={Star} tone="bg-orange-50 text-brivon-orange"
                  label="Avaliações por moderar" value={d.pending_reviews} />
                <AttentionItem href={`${base}/produtos?filtro=stock-baixo`} icon={AlertTriangle} tone="bg-red-50 text-red-700"
                  label="Variantes com stock baixo" value={d.low_stock.length} />
              </>
            )}
          </ul>
          {can(role, 'catalog') && d.low_stock.length > 0 && (
            <ul className="mt-3 space-y-2 border-t border-elevated pt-3">
              {d.low_stock.slice(0, 5).map((v) => (
                <li key={v.id} className="relative flex min-h-10 items-center justify-between gap-2 text-sm md:min-h-0">
                  <Link href={`${base}/produtos/${v.product_id}`} className="min-w-0 truncate after:absolute after:inset-0 hover:underline">
                    {v.name}<span className="text-muted"> {optionsLabel(v.options) && `· ${optionsLabel(v.options)}`}</span>
                  </Link>
                  <Badge tone={v.available === 0 ? 'bg-red-50 text-red-700' : 'bg-amber-soft text-amber'}>
                    {v.available === 0 ? 'Esgotado' : `${v.available} un.`}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {sales && (
          <Card title="Mais vendidos" action={<Link href={`${base}/produtos`} className="text-xs font-semibold text-brivon-blue hover:underline">Ver todos →</Link>}>
            {d.top_products.length === 0 ? <EmptyState title="Sem vendas no período" /> : (
              <ol className="space-y-3">
                {d.top_products.map((p, i) => {
                  const img = assetUrl(p.image);
                  return (
                    <li key={p.product_id} className="relative flex items-center gap-3">
                      <span className="w-4 text-center text-xs font-bold text-muted">{i + 1}</span>
                      <span className="size-11 shrink-0 overflow-hidden rounded-lg bg-elevated">
                        {img && <Image src={img} alt="" width={44} height={44} className="size-11 object-cover" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <Link href={`${base}/produtos/${p.product_id}`} className="block truncate text-sm font-semibold after:absolute after:inset-0 hover:underline">{p.name}</Link>
                        <span className="text-xs text-muted">{p.quantity} vendidos</span>
                      </span>
                      <span className="tnum text-sm font-semibold">{formatPrice(p.revenue)}</span>
                    </li>
                  );
                })}
              </ol>
            )}
          </Card>
        )}

        <Card title="Ações rápidas">
          <div className="grid grid-cols-2 gap-3">
            {can(role, 'catalog') && <QuickAction href={`${base}/produtos/novo`} icon={PackagePlus} label="Novo produto" tone="bg-orange-50 text-brivon-orange" />}
            {sales && <QuickAction href={`${base}/encomendas`} icon={ShoppingCart} label="Encomendas" tone="bg-violet-50 text-violet-700" />}
            {sales && <QuickAction href={`${base}/promocoes`} icon={TicketPercent} label="Criar cupão" tone="bg-emerald-soft text-emerald" />}
            {sales && <QuickAction href={`${base}/financas`} icon={BarChart3} label="Relatórios" tone="bg-sky-50 text-brivon-blue" />}
          </div>
        </Card>
      </aside>
    </div>
  );
}

function AttentionItem({ href, icon: Icon, tone, label, value }: {
  href: string; icon: React.ComponentType<{ className?: string }>; tone: string; label: string; value: number;
}) {
  return (
    <li>
      <Link href={href} className="flex min-h-11 items-center gap-3 rounded-xl px-2 py-2 hover:bg-canvas">
        <span className={`flex size-9 items-center justify-center rounded-lg ${tone}`}><Icon className="size-[18px]" /></span>
        <span className="flex-1 text-sm">{label}</span>
        <span className="tnum font-display text-lg font-bold">{value}</span>
      </Link>
    </li>
  );
}

function QuickAction({ href, icon: Icon, label, tone }: {
  href: string; icon: React.ComponentType<{ className?: string }>; label: string; tone: string;
}) {
  return (
    <Link href={href} className={`flex flex-col items-start gap-2 rounded-xl p-3 text-sm font-semibold transition hover:brightness-95 ${tone}`}>
      <Icon className="size-5" />
      {label}
    </Link>
  );
}
