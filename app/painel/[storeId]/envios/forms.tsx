'use client';

import { useActionState } from 'react';
import { ActionForm, CheckboxField, Field, FormMessage, SelectField, SubmitButton } from '@/components/form-ui';
import { addRate, addTaxOverride, updateTaxSettings } from './actions';

export function RateForm({ storeId, zoneId }: { storeId: string; zoneId: string }) {
  const [state, action] = useActionState(addRate.bind(null, storeId, zoneId), {});
  return (
    <ActionForm action={action} state={state} reset className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Nome" name="name" required placeholder="CTT Expresso 24h" />
        <SelectField label="Transportadora" name="carrier" defaultValue="ctt" options={[
          { value: 'ctt', label: 'CTT' }, { value: 'dpd', label: 'DPD' }, { value: 'gls', label: 'GLS' },
          { value: 'pickup', label: 'Levantamento / cacifo' }, { value: 'other', label: 'Outra' },
        ]} />
        <Field label="Preço" name="price" required prefix="€" inputMode="decimal" placeholder="5,90" />
      </div>
      <div className="grid gap-3 sm:grid-cols-4">
        <Field label="Grátis a partir de" name="free_over" prefix="€" inputMode="decimal" placeholder="50,00" />
        <Field label="Prazo mín. (dias)" name="min_days" inputMode="numeric" placeholder="1" />
        <Field label="Prazo máx. (dias)" name="max_days" inputMode="numeric" placeholder="2" />
        <Field label="Peso máx. (kg)" name="max_weight_kg" inputMode="decimal" placeholder="Sem limite" />
      </div>
      <FormMessage state={state} />
      <div><SubmitButton variant="secondary">Adicionar tarifa</SubmitButton></div>
    </ActionForm>
  );
}

export function TaxSettingsForm({ storeId, region, oss }: { storeId: string; region: string; oss: boolean }) {
  const [state, action] = useActionState(updateTaxSettings.bind(null, storeId), {});
  return (
    <ActionForm action={action} state={state} className="grid gap-4">
      <SelectField label="De onde são expedidas as encomendas?" name="tax_region" defaultValue={region} options={[
        { value: 'PT', label: 'Portugal Continental (23 / 13 / 6%)' },
        { value: 'PT-30', label: 'Madeira (22 / 12 / 4%)' },
        { value: 'PT-20', label: 'Açores (16 / 9 / 4%)' },
      ]} hint="Nas vendas em Portugal aplica-se a taxa da região de expedição." />
      <CheckboxField label="Regime OSS ativo (vendas à UE)" name="oss_enabled" defaultChecked={oss}
        hint="Ative se ultrapassou 10 000 €/ano em vendas a particulares noutros países da UE: passa a cobrar o IVA do país do cliente." />
      <FormMessage state={state} />
      <div><SubmitButton>Guardar IVA</SubmitButton></div>
    </ActionForm>
  );
}

export function TaxOverrideForm({ storeId }: { storeId: string }) {
  const [state, action] = useActionState(addTaxOverride.bind(null, storeId), {});
  return (
    <ActionForm action={action} state={state} reset className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-4">
        <Field label="País / região" name="region" required placeholder="ES" />
        <SelectField label="Classe" name="tax_class" defaultValue="reduced" options={[
          { value: 'normal', label: 'Normal' }, { value: 'intermediate', label: 'Intermédia' },
          { value: 'reduced', label: 'Reduzida' }, { value: 'exempt', label: 'Isento' },
        ]} />
        <Field label="Taxa (%)" name="rate" required inputMode="decimal" placeholder="10" />
        <Field label="Em vigor desde" name="valid_from" type="date" />
      </div>
      <FormMessage state={state} />
      <div><SubmitButton variant="secondary">Acrescentar taxa</SubmitButton></div>
    </ActionForm>
  );
}
