import { CheckCircle2, Landmark } from 'lucide-react';
import { formatPrice } from '@/lib/format';
import { formatDate } from '@/lib/painel';
import { groupIban, type BankDetails, type Transfer } from '@/lib/transfers';
import { CopyButton, ProofForm } from './buttons';

/** Pedido de transferência por pagar: dados bancários, referência e envio do comprovativo. */
export function TransferPanel({ transfer: t, bank, planName, canPay }: { transfer: Transfer; bank: BankDetails; planName: string; canPay: boolean }) {
  const lines: { label: string; value: string; copy?: string }[] = [
    { label: 'Titular', value: bank.holder },
    ...(bank.bank ? [{ label: 'Banco', value: bank.bank }] : []),
    { label: 'IBAN', value: groupIban(bank.iban), copy: bank.iban },
    { label: 'Referência (obrigatória)', value: t.reference, copy: t.reference },
    { label: 'Montante', value: formatPrice(t.amount_cents), copy: (t.amount_cents / 100).toFixed(2).replace('.', ',') },
  ];
  return (
    <section aria-labelledby="transferencia" className="rounded-2xl border border-line bg-surface p-4 sm:p-6">
      <div className="flex items-center gap-3">
        <Landmark className="size-5 shrink-0 text-brivon-blue" aria-hidden />
        <h2 id="transferencia" className="font-display text-lg font-semibold">Pagamento por transferência: {planName}, 1 ano</h2>
      </div>
      <dl className="mt-5 divide-y divide-elevated rounded-xl bg-canvas px-4">
        {lines.map((l) => (
          <div key={l.label} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
            <dt className="text-sm text-muted">{l.label}</dt>
            <dd className="flex min-w-0 items-center gap-3 text-sm font-semibold">
              <span className="tnum break-all">{l.value}</span>
              {l.copy && <CopyButton value={l.copy} label={l.label} />}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-muted">
        {formatPrice(t.net_cents)} + {formatPrice(t.vat_cents)} de IVA (23%). São 12 meses pelo preço de 10, contados depois dos dias que ainda tem.
      </p>
      <p className="mt-4 rounded-xl bg-amber-soft p-4 text-sm text-amber">
        Escreva a referência <strong>{t.reference}</strong> na descrição da transferência. Sem ela não conseguimos associar o pagamento à sua loja.
      </p>
      <div className="mt-5">
        {t.proof_path ? (
          <p role="status" className="flex items-center gap-2 rounded-xl bg-emerald-soft p-4 text-sm text-emerald">
            <CheckCircle2 className="size-5 shrink-0" aria-hidden />
            Comprovativo recebido a {formatDate(t.proof_uploaded_at)}. Ativamos o plano assim que o pagamento for confirmado.
          </p>
        ) : (
          <>
            {canPay && <ProofForm storeId={t.store_id} transferId={t.id} />}
            <p className="mt-3 text-xs text-muted">O pedido é válido até {formatDate(t.expires_at)}. A fatura é enviada depois da confirmação.</p>
          </>
        )}
      </div>
    </section>
  );
}
