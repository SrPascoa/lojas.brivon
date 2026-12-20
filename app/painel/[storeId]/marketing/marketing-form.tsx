'use client';

import { useActionState } from 'react';
import { ActionForm, Field, FormMessage, SubmitButton } from '@/components/form-ui';
import type { StoreSettings } from '@/lib/verticals';
import { updateMarketing } from './actions';

export function MarketingForm({ storeId, settings, pixelsLocked }: { storeId: string; settings: StoreSettings; pixelsLocked?: React.ReactNode }) {
  const [state, action] = useActionState(updateMarketing.bind(null, storeId), {});
  return (
    <ActionForm action={action} state={state} className="grid gap-4">
      <Field label="Frase de apresentação" name="tagline" defaultValue={settings.tagline} placeholder="Elegância Atlântica. Raízes Artesanais." />
      <Field label="Texto de apresentação (página inicial)" name="hero_text" defaultValue={settings.hero_text}
        placeholder="Peças feitas à mão em Portugal, com materiais naturais e entrega em 24h." hint="Até 200 caracteres. Aparece por baixo da frase." />
      <Field label="Faixa de topo da loja" name="free_shipping_banner" defaultValue={settings.free_shipping_banner}
        placeholder="Envio grátis em compras superiores a 50€" hint="Deixe vazio para esconder." />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Instagram" name="instagram_url" defaultValue={settings.instagram_url} placeholder="https://instagram.com/…" />
        <Field label="Facebook" name="facebook_url" defaultValue={settings.facebook_url} placeholder="https://facebook.com/…" />
      </div>
      <p className="pt-2 text-sm font-semibold">Medição (só ativa com consentimento de cookies)</p>
      {pixelsLocked ?? (
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Google Analytics 4" name="ga4_id" defaultValue={settings.ga4_id} placeholder="G-XXXXXXX" />
          <Field label="Meta Pixel" name="meta_pixel_id" defaultValue={settings.meta_pixel_id} placeholder="123456789012345" />
          <Field label="Google Ads" name="google_ads_id" defaultValue={settings.google_ads_id} placeholder="AW-XXXXXXX" />
        </div>
      )}
      <FormMessage state={state} />
      <div><SubmitButton>Guardar</SubmitButton></div>
    </ActionForm>
  );
}
