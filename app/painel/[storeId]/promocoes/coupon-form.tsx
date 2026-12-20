'use client';

import { useActionState, useState } from 'react';
import { ActionForm, Field, FormMessage, SelectField, SubmitButton } from '@/components/form-ui';
import { createCoupon, issueGiftCard } from './actions';

export function CouponForm({ storeId }: { storeId: string }) {
  const [state, action] = useActionState(createCoupon.bind(null, storeId), {});
  const [mode, setMode] = useState<'code' | 'auto'>('code');
  const [type, setType] = useState('percent');
  return (
    <ActionForm action={action} state={state} reset className="grid gap-4">
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'code', label: 'Cupão com código' },
          { id: 'auto', label: 'Desconto automático (sem código)' },
        ].map((m) => (
          <label key={m.id} className={`cursor-pointer rounded-full border px-3.5 py-3 text-xs md:py-1.5 font-semibold transition ${
            mode === m.id ? 'border-ink bg-ink text-white' : 'border-line bg-canvas text-ink hover:bg-elevated'
          }`}>
            <input type="radio" name="mode" value={m.id} checked={mode === m.id}
              onChange={() => setMode(m.id as 'code' | 'auto')} className="sr-only" />
            {m.label}
          </label>
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {mode === 'code'
          ? <Field label="Código" name="code" required placeholder="VERAO15" hint="O cliente escreve-o no checkout." />
          : <Field label="Nome da promoção" name="title" required placeholder="Saldos de Inverno" hint="Aplica-se sozinha no cesto quando cumpre as condições." />}
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium text-slate-700">Tipo</span>
          <select name="type" value={type} onChange={(e) => setType(e.target.value)}
            className="h-11 rounded-lg border border-line-strong bg-canvas px-3 text-[15px] focus:border-ink focus:outline-none">
            <option value="percent">Percentagem</option>
            <option value="fixed">Valor fixo (€)</option>
            <option value="free_shipping">Portes grátis</option>
          </select>
        </label>
        {type !== 'free_shipping'
          ? <Field label={type === 'percent' ? 'Desconto (%)' : 'Desconto (€)'} name="value" required inputMode="decimal" placeholder={type === 'percent' ? '15' : '10,00'} />
          : <input type="hidden" name="value" value="0" />}
      </div>
      <div className="grid gap-4 sm:grid-cols-4">
        <Field label="Compra mínima (€)" name="min_subtotal" inputMode="decimal" placeholder="0,00" />
        <Field label="Limite total de usos" name="max_uses" inputMode="numeric" placeholder="Sem limite" />
        <Field label="Início" name="starts_at" type="date" />
        <Field label="Fim" name="ends_at" type="date" />
      </div>
      <SelectField label="Usos por cliente" name="max_uses_per_customer" defaultValue={mode === 'auto' ? '' : '1'} options={[
        { value: '1', label: '1 vez por cliente' }, { value: '', label: 'Sem limite por cliente' },
      ]} />
      <FormMessage state={state} />
      <div><SubmitButton>{mode === 'auto' ? 'Ativar desconto automático' : 'Criar cupão'}</SubmitButton></div>
    </ActionForm>
  );
}

export function GiftCardForm({ storeId }: { storeId: string }) {
  const [state, action] = useActionState(issueGiftCard.bind(null, storeId), {});
  return (
    <ActionForm action={action} state={state} reset className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Valor (€)" name="amount" required inputMode="decimal" placeholder="50,00" hint="Entre 1,00 € e 5 000,00 €." />
        <Field label="E-mail do destinatário (opcional)" name="recipient_email" type="email" placeholder="cliente@exemplo.pt"
          hint="Se preencher, enviamos o cartão por e-mail." />
        <Field label="Nome do destinatário (opcional)" name="recipient_name" placeholder="Ana Silva" />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Mensagem / nota (opcional)" name="note" placeholder="Feliz aniversário!" />
        <Field label="Validade (opcional)" name="expires_at" type="date" />
        <Field label="Código personalizado (opcional)" name="custom_code" placeholder="Gerado automaticamente" />
      </div>
      <FormMessage state={state} />
      <div><SubmitButton variant="secondary">Emitir cartão-oferta</SubmitButton></div>
    </ActionForm>
  );
}
