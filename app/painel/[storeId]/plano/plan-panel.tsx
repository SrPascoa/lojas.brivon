import { AlertTriangle, CheckCircle2, Clock } from 'lucide-react';
import { MiniSubmit } from '@/components/form-ui';
import { IncludedInAll, PlanCards } from '@/components/plans/plan-cards';
import { billingConfigured } from '@/lib/billing';
import { formatPrice } from '@/lib/format';
import { formatDate, getStoreContext } from '@/lib/painel';
import { ANNUAL_PAID_MONTHS, getStoreAccess, listPlans, RECOMMENDED_PLAN } from '@/lib/plans';
import { bankDetails, type Transfer } from '@/lib/transfers';
import { openBillingPortal } from './actions';
import { ChoosePlanButton, TransferButton } from './buttons';
import { TransferPanel } from './transfer-panel';

type Subscription = { stripe_customer_id: string | null; stripe_subscription_id: string | null; stripe_status: string | null; current_period_end: string | null; cancel_at_period_end: boolean;
  payment_method: 'stripe' | 'transfer'; paid_until: string | null; grace_until: string | null };

export const daysLeft = (iso: string | null) => (iso ? Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000)) : 0);

/** Estado da subscrição + escolha de plano. Usado na página "Plano" e no ecrã de loja bloqueada. */
export async function PlanPanel({ storeId, locked = false }: { storeId: string; locked?: boolean }) {
  const { db, store, role } = await getStoreContext(storeId);
  const canPay = role === 'owner' || role === 'admin';
  const [plans, access, { data: subData }, usage, { data: transfers }, { data: deal }] = await Promise.all([
    listPlans(),
    getStoreAccess(storeId),
    db.from('platform_subscriptions')
      .select('stripe_customer_id, stripe_subscription_id, stripe_status, current_period_end, cancel_at_period_end, payment_method, paid_until, grace_until')
      .eq('store_id', storeId).maybeSingle(),
    Promise.all([
      db.from('products').select('id', { count: 'exact', head: true }).eq('store_id', storeId).is('deleted_at', null),
      db.from('store_members').select('id', { count: 'exact', head: true }).eq('store_id', storeId).is('deleted_at', null),
    ]),
    db.from('platform_transfers').select('*').eq('store_id', storeId).is('deleted_at', null).order('created_at', { ascending: false }).limit(1),
    db.from('stores').select('custom_monthly_cents').eq('id', storeId).maybeSingle(),
  ]);
  const sub = subData as Subscription | null;
  const subscribed = Boolean(sub?.stripe_subscription_id && !['canceled', 'incomplete', 'incomplete_expired'].includes(sub.stripe_status ?? ''));
  const current = plans.find((p) => p.code === store.plan_code);
  const trialDays = daysLeft(store.trial_ends_at);
  // Durante a experiência não há limites de catálogo nem de equipa (só contam depois, no plano escolhido).
  const inTrial = store.billing_status === 'trial' && access.open && trialDays > 0;
  const limits = inTrial ? null : current;
  const last = (transfers?.[0] ?? null) as Transfer | null;
  const pending = last?.status === 'pending' ? last : null;
  const bank = bankDetails();
  const future = (iso: string | null | undefined) => Boolean(iso && new Date(iso).getTime() > Date.now());
  const paidByTransfer = sub?.payment_method === 'transfer' && future(sub.paid_until);
  const canRenew = paidByTransfer && daysLeft(sub!.paid_until) <= 60;
  // Só a cortesia mantém a loja aberta: experiência ou ano pago já terminados, à espera do dinheiro.
  const onGrace = future(sub?.grace_until) && (store.billing_status === 'cancelled'
    || (store.billing_status === 'trial' && Boolean(store.trial_ends_at) && !future(store.trial_ends_at))
    || (sub?.payment_method === 'transfer' && !paidByTransfer));

  let status: { tone: string; icon: React.ReactNode; title: string; detail: string };
  if (!access.open) {
    status = {
      tone: 'border-red-200 bg-red-50 text-red-800', icon: <AlertTriangle className="size-5 shrink-0" aria-hidden />,
      title: store.billing_status === 'trial' ? 'O período experimental terminou' : sub?.payment_method === 'transfer' ? 'O ano pago terminou' : 'A subscrição não está ativa',
      detail: 'A loja não aceita encomendas até escolher um plano. Produtos, clientes e definições continuam guardados.',
    };
  } else if (onGrace) {
    status = {
      tone: 'border-sky-200 bg-sky-50 text-sky-900', icon: <Clock className="size-5 shrink-0" aria-hidden />,
      title: 'À espera da sua transferência',
      detail: `A loja mantém-se aberta até ${formatDate(sub!.grace_until)} enquanto confirmamos o pagamento.`,
    };
  } else if (store.billing_status === 'trial') {
    status = {
      tone: 'border-sky-200 bg-sky-50 text-sky-900', icon: <Clock className="size-5 shrink-0" aria-hidden />,
      title: `Período experimental: ${trialDays === 1 ? 'falta 1 dia' : `faltam ${trialDays} dias`}`,
      detail: subscribed
        ? `Subscrição feita: a primeira cobrança do plano ${current?.name} acontece a ${formatDate(store.trial_ends_at!)}.`
        : `Tem todas as funcionalidades, sem limites, até ${formatDate(store.trial_ends_at!)}. Escolha um plano antes disso para continuar a vender (só paga quando a experiência terminar).`,
    };
  } else if (store.billing_status === 'past_due') {
    status = {
      tone: 'border-amber-200 bg-amber-50 text-amber-900', icon: <AlertTriangle className="size-5 shrink-0" aria-hidden />,
      title: 'Pagamento em falta',
      detail: 'Não conseguimos cobrar a última mensalidade. Atualize o cartão ou o débito direto para a loja não fechar.',
    };
  } else {
    status = {
      tone: 'border-emerald-200 bg-emerald-soft text-emerald', icon: <CheckCircle2 className="size-5 shrink-0" aria-hidden />,
      title: `Plano ${current?.name ?? store.plan_code} ativo`,
      detail: paidByTransfer
        ? `Pago por transferência até ${formatDate(sub!.paid_until)}.${canRenew ? ' Já pode renovar por mais um ano.' : ' Avisamos por e-mail antes de terminar.'}`
        : sub?.cancel_at_period_end && sub.current_period_end
        ? `Cancelamento agendado: a loja fecha a ${formatDate(sub.current_period_end)}. Pode retomar no portal de pagamento.`
        : sub?.current_period_end ? `Próxima cobrança a ${formatDate(sub.current_period_end)}.` : 'Faturação por acordo direto com a Brivon.',
    };
  }

  return (
    <div className="space-y-6">
      <div className={`flex flex-wrap items-start justify-between gap-4 rounded-2xl border p-5 ${status.tone}`}>
        <div className="flex gap-3">
          {status.icon}
          <div>
            <p className="font-semibold">{status.title}</p>
            <p className="mt-0.5 text-sm opacity-90">{status.detail}</p>
            <p className="mt-2 text-xs opacity-80">
              Utilização: {usage[0].count ?? 0}{limits?.max_products ? ` / ${limits.max_products}` : ''} produtos
              · {usage[1].count ?? 0}{limits?.max_members ? ` / ${limits.max_members}` : ''} membros
              {inTrial && ' · sem limites durante a experiência'}
            </p>
          </div>
        </div>
        {canPay && sub?.stripe_customer_id && (
          <form action={openBillingPortal.bind(null, storeId)}>
            <MiniSubmit>Pagamento e faturas</MiniSubmit>
          </form>
        )}
      </div>

      {pending && bank && <TransferPanel transfer={pending} bank={bank} planName={plans.find((p) => p.code === pending.plan_code)?.name ?? pending.plan_code} canPay={canPay} />}
      {last?.status === 'rejected' && (
        <p role="status" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">
          O pagamento {last.reference} não foi confirmado: {last.rejection_reason}
        </p>
      )}

      {!canPay && (
        <p className="rounded-xl bg-canvas p-4 text-sm text-muted">
          Só o owner ou um administrador da loja podem escolher o plano.{locked && ' Peça-lhes que regularizem a subscrição.'}
        </p>
      )}
      {canPay && !billingConfigured() && (
        <p className="rounded-xl bg-amber-soft p-4 text-sm text-amber">
          Os pagamentos online da Brivon ainda não estão ativos neste ambiente (falta BRIVON_STRIPE_SECRET_KEY).
        </p>
      )}

      <PlanCards plans={plans} current={subscribed || store.billing_status === 'active' ? store.plan_code : null} cta={(p) => {
        if (!canPay) return null;
        const contracted = subscribed || store.billing_status === 'active' || store.billing_status === 'past_due';
        const isCurrent = contracted && p.code === store.plan_code;
        const net = ANNUAL_PAID_MONTHS * (isCurrent ? deal?.custom_monthly_cents ?? p.monthly_cents : p.monthly_cents);
        const transfer = bank && !subscribed && !pending?.proof_path && (!paidByTransfer || (isCurrent && canRenew)) && (
          <TransferButton storeId={storeId} planCode={p.code}
            label={`${paidByTransfer ? 'Renovar' : 'Pagar'} 1 ano por transferência: ${formatPrice(net)} + IVA`}
            confirm={`Criar um pedido de pagamento por transferência de 1 ano do plano ${p.name} (${formatPrice(net)} + IVA)? São 12 meses pelo preço de ${ANNUAL_PAID_MONTHS}.`} />
        );
        if (paidByTransfer) {
          return isCurrent ? <><p className="flex h-11 items-center justify-center rounded-lg bg-canvas text-sm font-semibold text-muted">O seu plano</p>{transfer}</> : null;
        }
        if (subscribed) {
          if (isCurrent) return <p className="flex h-11 items-center justify-center rounded-lg bg-canvas text-sm font-semibold text-muted">O seu plano</p>;
          const up = p.monthly_cents > (current?.monthly_cents ?? 0);
          return <ChoosePlanButton storeId={storeId} planCode={p.code} primary={up} label={up ? `Subir para ${p.name}` : `Mudar para ${p.name}`}
            confirm={`Mudar para o plano ${p.name}? ${up ? 'Paga já a diferença proporcional deste mês.' : 'O crédito da diferença passa para a próxima fatura.'}`} />;
        }
        return (
          <>
            <ChoosePlanButton storeId={storeId} planCode={p.code} primary={contracted ? isCurrent : p.code === RECOMMENDED_PLAN}
              label={`Subscrever ${p.name}`} />
            {transfer}
          </>
        );
      }} />

      <IncludedInAll />
      <p className="text-xs text-muted">
        Valores sem IVA (23%). Cobrança mensal por cartão ou débito direto SEPA, com fatura em nome da empresa.
        {bank && ` Por transferência bancária paga 1 ano de uma vez: 12 meses pelo preço de ${ANNUAL_PAID_MONTHS}.`}{' '}
        Sem comissões sobre as vendas e sem fidelização: cancela no portal de pagamento e a loja fica ativa até ao fim do mês pago.
      </p>
    </div>
  );
}
