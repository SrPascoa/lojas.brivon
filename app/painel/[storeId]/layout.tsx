import { Announcements, type Announcement } from '@/components/painel/announcements';
import { PlanGate } from '@/components/painel/plan-gate';
import { PanelShell, type NavItem, type Notification } from '@/components/painel/shell';
import { SupportMode } from '@/components/painel/support-mode';
import { ROLE_LABELS } from '@/lib/auth';
import { can, formatDate, getStoreContext, orderNumber, timeAgo } from '@/lib/painel';
import { getStoreAccess, TRIAL_REMINDER_DAYS } from '@/lib/plans';
import { assetUrl } from '@/lib/supabase';
import { signOut } from '../../entrar/actions';
import { endSupportAction } from '../../developer/actions';
import { publishStore } from './actions';
import { daysLeft, PlanPanel } from './plano/plan-panel';

export default async function StorePanelLayout({ children, params }: { children: React.ReactNode; params: Promise<{ storeId: string }> }) {
  const { storeId } = await params;
  const { user, store, role, support, db } = await getStoreContext(storeId);
  const base = `/painel/${storeId}`;
  const orders = can(role, 'orders');
  const catalog = can(role, 'catalog');

  // Contadores e notificações (cada consulta respeita o RLS do papel).
  const [toHandle, pendingReviews, recent, integrations, lowStock, openReturns, access, subscription, announcements] = await Promise.all([
    orders
      ? db.from('orders').select('id', { count: 'exact', head: true }).eq('store_id', storeId).is('deleted_at', null).in('status', ['paid', 'processing'])
      : null,
    catalog
      ? db.from('reviews').select('id', { count: 'exact', head: true }).eq('store_id', storeId).is('deleted_at', null).eq('status', 'pending')
      : null,
    orders
      ? db.from('orders').select('id, number, total_cents, placed_at, status').eq('store_id', storeId).is('deleted_at', null)
          .order('placed_at', { ascending: false }).limit(3)
      : null,
    can(role, 'store')
      ? db.from('store_integrations').select('provider, is_active, secret_id').eq('store_id', storeId).is('deleted_at', null)
      : null,
    catalog ? db.rpc('store_dashboard', { p_store_id: storeId, p_days: 1 }, { get: true }) : null,
    orders
      ? db.from('return_requests').select('id', { count: 'exact', head: true }).eq('store_id', storeId).is('deleted_at', null).in('status', ['requested', 'received'])
      : null,
    getStoreAccess(storeId),
    can(role, 'store')
      ? db.from('platform_subscriptions').select('stripe_subscription_id, stripe_status, payment_method, paid_until, grace_until').eq('store_id', storeId).maybeSingle()
      : null,
    db.from('platform_announcements').select('id, title, body, severity').eq('published', true).is('deleted_at', null)
      .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
      .or(store.billing_status === 'trial' ? 'plan_code.is.null' : `plan_code.is.null,plan_code.eq.${store.plan_code}`)
      .order('created_at', { ascending: false }).limit(3),
  ]);

  const nav: NavItem[] = [
    { href: base, label: 'Dashboard', icon: 'dashboard' },
    ...(catalog ? [{ href: `${base}/produtos`, label: 'Produtos', icon: 'products' }] : []),
    ...(orders ? [
      { href: `${base}/encomendas`, label: 'Encomendas', icon: 'orders', badge: toHandle?.count ?? 0 },
      { href: `${base}/devolucoes`, label: 'Devoluções', icon: 'returns', badge: openReturns?.count ?? 0 },
      { href: `${base}/clientes`, label: 'Clientes', icon: 'customers' },
    ] : []),
    ...(catalog ? [{ href: `${base}/avaliacoes`, label: 'Avaliações', icon: 'reviews', badge: pendingReviews?.count ?? 0 }] : []),
    ...(orders ? [{ href: `${base}/promocoes`, label: 'Promoções', icon: 'promotions' }] : []),
    ...(can(role, 'store') ? [{ href: `${base}/marketing`, label: 'Marketing', icon: 'marketing' }] : []),
    ...(orders ? [{ href: `${base}/financas`, label: 'Finanças', icon: 'finance' }] : []),
    ...(can(role, 'store') ? [{ href: `${base}/envios`, label: 'Envios e IVA', icon: 'shipping' }] : []),
    ...(can(role, 'store') ? [{ href: `${base}/plano`, label: 'Plano', icon: 'plan' }] : []),
    { href: `${base}/definicoes`, label: 'Definições', icon: 'settings' },
  ];

  // Plano: experiência a terminar, pagamento em falta, ou loja fechada (sem plano pago).
  const subscribed = Boolean(subscription?.data?.stripe_subscription_id && !['canceled', 'incomplete', 'incomplete_expired'].includes(subscription.data.stripe_status ?? ''));
  const locked = !access.open && role !== 'support';
  const trialLeft = daysLeft(store.trial_ends_at);
  const paidLeft = subscription?.data?.payment_method === 'transfer' && subscription.data.paid_until ? daysLeft(subscription.data.paid_until) : null;
  const trialOver = store.billing_status === 'trial' && Boolean(store.trial_ends_at) && trialLeft === 0;
  const onGrace = daysLeft(subscription?.data?.grace_until ?? null) > 0 && (store.billing_status === 'cancelled' || trialOver || paidLeft === 0);
  const planText = !access.open ? null
    : onGrace
      ? { tone: 'bg-sky-50 text-sky-900', text: `À espera da sua transferência: a loja mantém-se aberta até ${formatDate(subscription?.data?.grace_until)}.` }
    : paidLeft != null && paidLeft > 0 && paidLeft <= 30
      ? { tone: 'bg-amber-soft text-amber', text: `O ano pago termina ${paidLeft === 1 ? 'amanhã' : `dentro de ${paidLeft} dias`}. Renove para a loja não fechar.` }
    : store.billing_status === 'trial' && (role === 'owner' || role === 'admin') && !subscribed
        && trialLeft > 0 && trialLeft <= TRIAL_REMINDER_DAYS && !daysLeft(subscription?.data?.grace_until ?? null)
      ? { tone: 'bg-sky-50 text-sky-900', text: `A experiência grátis termina ${trialLeft === 1 ? 'amanhã' : `dentro de ${trialLeft} dias`}. Escolha um plano para continuar a vender sem interrupções (só paga quando a experiência terminar).` }
      : store.billing_status === 'past_due'
        ? { tone: 'bg-amber-soft text-amber', text: 'Pagamento da mensalidade em falta: atualize o método de pagamento para a loja não fechar.' }
        : null;
  const planBanner = planText && { ...planText, link: can(role, 'store') };

  const notifications: Notification[] = [];
  for (const o of recent?.data ?? []) {
    if (Date.now() - new Date(o.placed_at).getTime() > 3 * 86400000) continue;
    notifications.push({
      href: `${base}/encomendas/${o.id}`,
      title: `Nova encomenda ${orderNumber(o.number)}`,
      detail: `${(o.total_cents / 100).toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' })} · ${timeAgo(o.placed_at)}`,
      tone: 'emerald',
    });
  }
  const low = (lowStock?.data as { low_stock?: unknown[] } | null)?.low_stock?.length ?? 0;
  if (low) notifications.push({ href: `${base}/produtos?filtro=stock-baixo`, title: 'Stock baixo', detail: `${low} variante(s) com poucas unidades`, tone: 'amber' });
  if (openReturns?.count) {
    notifications.push({ href: `${base}/devolucoes`, title: 'Devoluções por tratar', detail: `${openReturns.count} à espera de decisão ou reembolso`, tone: 'blue' });
  }
  if (pendingReviews?.count) {
    notifications.push({ href: `${base}/avaliacoes`, title: 'Avaliações por moderar', detail: `${pendingReviews.count} à espera de aprovação`, tone: 'orange' });
  }

  const paymentsReady = (integrations?.data ?? []).some((i) => ['stripe', 'ifthenpay', 'easypay'].includes(i.provider) && i.secret_id);

  return (
    <PanelShell
      base={base}
      store={{ name: store.name, slug: store.slug, logo: assetUrl(store.logo_path), status: store.status }}
      user={{ email: user.email ?? '', role: ROLE_LABELS[role] }}
      nav={nav}
      notifications={notifications}
      showPaymentsPromo={can(role, 'store') && !paymentsReady}
      signOut={signOut}
      publish={role === 'owner' ? publishStore.bind(null, storeId) : undefined}
    >
      {support && (
        <SupportMode storeId={storeId} reason={support.reason} expiresAt={support.expires_at} endAction={endSupportAction.bind(null, storeId)} />
      )}
      <Announcements items={(announcements.data ?? []) as Announcement[]} />
      <PlanGate planHref={`${base}/plano`} locked={locked} banner={planBanner} lockedView={locked ? (
        <div className="mx-auto max-w-6xl">
          <h1 className="mb-6 text-2xl font-bold sm:text-3xl">Escolha um plano para reabrir a loja</h1>
          <PlanPanel storeId={storeId} locked />
        </div>
      ) : null}>
        {children}
      </PlanGate>
    </PanelShell>
  );
}
