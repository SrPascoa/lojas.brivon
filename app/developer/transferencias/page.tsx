import Link from 'next/link';
import { Card, EmptyState, PageHeader } from '@/components/painel/ui';
import { requireConsole } from '@/lib/console';
import { formatPrice } from '@/lib/format';
import { formatDate, formatDateTime } from '@/lib/painel';
import { listPlans } from '@/lib/plans';
import { bankDetails, type Transfer } from '@/lib/transfers';
import { ConfirmTransferForm, RejectTransferForm, ReopenTransferForm } from './forms';

const LABELS: Record<Transfer['status'], string> = {
  pending: 'Por confirmar', confirmed: 'Confirmada', rejected: 'Recusada', expired: 'Caducada', cancelled: 'Substituída',
};

/** Transferências das empresas: confirmar (dinheiro na conta), recusar ou reabrir. */
export default async function TransfersPage() {
  const { db } = await requireConsole();
  const [{ data }, plans] = await Promise.all([
    db.from('platform_transfers').select('*, stores (name)')
      .is('deleted_at', null).neq('status', 'cancelled').order('created_at', { ascending: false }).limit(200),
    listPlans(),
  ]);
  const planName = new Map(plans.map((p) => [p.code, p.name]));
  const all = (data ?? []) as (Transfer & { stores: { name: string } | null })[];
  // Primeiro o que pede decisão: com comprovativo, depois os restantes pendentes.
  const rank = (t: Transfer) => (t.status !== 'pending' ? 2 : t.proof_path ? 0 : 1);
  const list = [...all].sort((a, b) => rank(a) - rank(b));

  // Links de curta duração: o bucket é privado.
  const paths = list.flatMap((t) => (t.status === 'pending' && t.proof_path ? [t.proof_path] : []));
  const signed = paths.length ? (await db.storage.from('payment-proofs').createSignedUrls(paths, 600)).data ?? [] : [];
  const proofUrl = new Map(signed.map((s) => [s.path, s.signedUrl]));

  return (
    <>
      <PageHeader title="Transferências bancárias" subtitle="Confirme só depois de ver o dinheiro na conta, com a mesma referência. Confirmar ativa o plano por 1 ano." />
      {!bankDetails() && (
        <p className="mb-4 rounded-xl bg-amber-soft p-4 text-sm text-amber">Falta um BRIVON_IBAN válido: as empresas não veem esta opção.</p>
      )}
      {list.length === 0 ? (
        <EmptyState title="Ainda não há pedidos">Quando uma empresa escolher pagar 1 ano por transferência, o pedido aparece aqui.</EmptyState>
      ) : (
        <Card><ul className="-my-4 divide-y divide-elevated">
          {list.map((t) => (
            <li key={t.id} className="py-4 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p>
                    <span className="font-mono text-xs font-bold">{t.reference}</span>{' · '}
                    <Link href={`/developer/empresas/${t.store_id}`} className="font-semibold hover:underline">{t.stores?.name ?? '—'}</Link>
                  </p>
                  <p className="text-xs text-muted">
                    {planName.get(t.plan_code) ?? t.plan_code} · 1 ano · pedido a {formatDateTime(t.created_at)}
                    {t.status === 'pending' && !t.proof_path && ` · válido até ${formatDate(t.expires_at)}`}
                    {t.status === 'confirmed' && ` · pago até ${formatDate(t.period_end)}`}
                    {t.status === 'rejected' && ` · ${t.rejection_reason}`}
                  </p>
                </div>
                <div className="text-right">
                  <p className="tnum font-semibold">{formatPrice(t.amount_cents)}</p>
                  <p className={`text-xs font-semibold ${t.status === 'pending' ? 'text-amber' : t.status === 'confirmed' ? 'text-emerald' : 'text-muted'}`}>{LABELS[t.status]}</p>
                </div>
              </div>
              {t.status === 'pending' && (
                <div className="mt-3 flex flex-wrap items-start gap-4">
                  {t.proof_path
                    ? proofUrl.get(t.proof_path)
                      ? <a href={proofUrl.get(t.proof_path) ?? undefined} target="_blank" rel="noopener noreferrer" className="flex h-11 items-center md:h-8 text-xs font-semibold text-brivon-blue hover:underline">Ver comprovativo</a>
                      : <span className="flex h-11 items-center md:h-8 text-xs text-red-700">Comprovativo indisponível</span>
                    : <span className="flex h-11 items-center md:h-8 text-xs text-muted">Sem comprovativo</span>}
                  <ConfirmTransferForm id={t.id} summary={`${t.reference}, ${t.stores?.name ?? ''}, ${formatPrice(t.amount_cents)}`} />
                  <RejectTransferForm id={t.id} />
                </div>
              )}
              {t.status === 'expired' && <div className="mt-3"><ReopenTransferForm id={t.id} /></div>}
            </li>
          ))}
        </ul></Card>
      )}
    </>
  );
}
