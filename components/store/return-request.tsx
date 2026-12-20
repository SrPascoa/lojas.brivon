'use client';

import { PackageOpen } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { requestReturn } from '@/app/[store]/actions';

type Item = { id: string; name: string; label: string | null; returnable: number };

const REASONS = [
  { value: 'desistencia', label: 'Mudei de ideias (direito de livre resolução)' },
  { value: 'tamanho', label: 'Tamanho ou medida não serve' },
  { value: 'defeito', label: 'Chegou com defeito ou danificado' },
  { value: 'errado', label: 'Recebi um artigo errado' },
  { value: 'outro', label: 'Outro motivo' },
];

/** Formulário de pedido de devolução: escolhe artigos e quantidades, motivo e nota. */
export function ReturnRequestForm({ slug, orderId, token, items, deadline, perishable }: {
  slug: string; orderId: string; token: string; items: Item[]; deadline: string; perishable: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [pending, start] = useTransition();
  const reasons = perishable ? REASONS.filter((r) => r.value !== 'desistencia') : REASONS;
  const chosen = Object.values(qty).reduce((s, n) => s + n, 0);

  if (!open) {
    return (
      <div>
        <button type="button" onClick={() => setOpen(true)}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border max-sm:w-full border-line-strong bg-surface px-5 text-sm font-semibold hover:border-ink">
          <PackageOpen className="size-4" aria-hidden /> Pedir devolução
        </button>
        <p className="mt-2 text-xs text-muted">Pode pedir até {deadline}.</p>
      </div>
    );
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!chosen) return setError('Escolha pelo menos um artigo.');
    if (!reason) return setError('Escolha o motivo.');
    start(async () => {
      const r = await requestReturn(slug, orderId, token, {
        items: Object.entries(qty).filter(([, n]) => n > 0).map(([order_item_id, quantity]) => ({ order_item_id, quantity })),
        reason, note,
      });
      if (!r.ok) return setError(r.error);
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <fieldset>
        <legend className="mb-2 text-sm font-semibold">Que artigos quer devolver?</legend>
        <ul className="divide-y divide-line rounded-lg border border-line">
          {items.filter((i) => i.returnable > 0).map((i) => (
            <li key={i.id} className="flex items-center justify-between gap-3 p-3 text-sm">
              <span>{i.name}{i.label && <span className="text-muted"> · {i.label}</span>}</span>
              <select aria-label={`Quantidade a devolver de ${i.name}`} value={qty[i.id] ?? 0}
                onChange={(e) => setQty({ ...qty, [i.id]: Number(e.target.value) })}
                className="h-11 shrink-0 rounded-lg border border-line-strong bg-surface px-3 sm:h-10 sm:px-2">
                {Array.from({ length: i.returnable + 1 }, (_, n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </li>
          ))}
        </ul>
      </fieldset>
      <label className="block text-sm">
        <span className="mb-1 block font-semibold">Motivo</span>
        <select value={reason} onChange={(e) => setReason(e.target.value)} required
          className="h-11 w-full rounded-lg border border-line-strong bg-surface px-3">
          <option value="">Escolha…</option>
          {reasons.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
        </select>
      </label>
      <label className="block text-sm">
        <span className="mb-1 block font-semibold">Nota para a loja (opcional)</span>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={1000}
          className="w-full rounded-lg border border-line-strong bg-surface p-3" placeholder="Ex.: prefiro trocar pelo tamanho M." />
      </label>
      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <button disabled={pending} className="inline-flex h-11 items-center justify-center rounded-lg bg-ink px-5 max-sm:flex-1 text-sm font-semibold text-white disabled:opacity-60">
          {pending ? 'A enviar…' : 'Enviar pedido'}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="h-11 px-3 text-sm text-muted hover:text-ink">Cancelar</button>
      </div>
      <p className="text-xs text-muted">A loja responde por e-mail com as instruções. O reembolso é feito pelo mesmo meio de pagamento depois de os artigos chegarem.</p>
    </form>
  );
}
