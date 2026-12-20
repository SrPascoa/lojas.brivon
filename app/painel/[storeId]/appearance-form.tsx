'use client';

import { Check } from 'lucide-react';
import { useActionState, useState } from 'react';
import { ActionForm, Field, FormMessage, SubmitButton, TextareaField } from '@/components/form-ui';
import { cn } from '@/lib/utils';
import {
  ASPECTS, FONTS, isValidAccent, PALETTES, TEMPLATES, VERTICALS,
  type AspectId, type FontId, type PaletteId, type StoreSettings, type TemplateId, type VerticalId,
} from '@/lib/verticals';
import { updateAppearance } from './actions';

// Esquemas dos modelos (só ilustração): cabeçalho, destaque inicial e cartões.
function TemplateSketch({ id, color }: { id: TemplateId; color: string }) {
  const bar = 'rounded-sm bg-line-strong';
  if (id === 'boutique') {
    return (
      <div className="flex flex-col gap-1.5">
        <div className="flex justify-center"><span className={`${bar} h-1.5 w-8`} /></div>
        <div className="flex h-12 flex-col justify-end gap-1 rounded bg-slate-700 p-1.5">
          <span className="h-1.5 w-12 rounded-sm bg-white/80" /><span className="h-1 w-8 rounded-sm bg-white/50" />
        </div>
        <div className="grid grid-cols-3 gap-1.5">{[0, 1, 2].map((i) => <span key={i} className="h-7 rounded-sm bg-elevated" />)}</div>
      </div>
    );
  }
  if (id === 'mercado') {
    return (
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-1.5"><span className={`${bar} h-1.5 w-5`} /><span className="h-2 flex-1 rounded-full border border-line-strong" /></div>
        <span className="h-1.5 rounded-sm bg-slate-700" />
        <div className="grid h-10 grid-cols-3 gap-1"><span className="col-span-2 rounded bg-slate-700" /><span className="rounded bg-red-600" /></div>
        <div className="grid grid-cols-5 gap-1">{[0, 1, 2, 3, 4].map((i) => <span key={i} className="h-5 rounded-sm border border-line-strong" />)}</div>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between"><span className={`${bar} h-1.5 w-8`} /><span className="h-2 w-10 rounded-full border border-line-strong" /></div>
      <div className="grid h-12 grid-cols-2 gap-1.5 rounded p-1" style={{ background: `color-mix(in srgb, ${color} 10%, white)` }}>
        <span className="flex flex-col justify-center gap-1"><span className="h-1.5 w-10 rounded-sm bg-slate-700" /><span className="h-1 w-7 rounded-sm bg-line-strong" /></span>
        <span className="rounded-sm bg-line-strong" />
      </div>
      <div className="grid grid-cols-4 gap-1">{[0, 1, 2, 3].map((i) => <span key={i} className="h-6 rounded-sm border border-line-strong" />)}</div>
    </div>
  );
}

const ASPECT_BOX: Record<AspectId, string> = { retrato: 'h-9 w-7', quadrado: 'size-8', paisagem: 'h-7 w-9' };

function Legend({ children, hint }: { children: React.ReactNode; hint?: string }) {
  return (
    <legend className="mb-2 text-[13px] font-medium text-slate-700">
      {children}{hint && <span className="ml-2 font-normal text-muted">{hint}</span>}
    </legend>
  );
}

// Ramo, cores, tipo de letra, fotografias e textos da montra. Mudar o ramo aplica as escolhas recomendadas.
export function AppearanceForm({ storeId, settings, storeName }: { storeId: string; settings: StoreSettings; storeName: string }) {
  const [state, action] = useActionState(updateAppearance.bind(null, storeId), {});
  const initialVertical: VerticalId = settings.vertical && settings.vertical in VERTICALS ? settings.vertical : 'geral';
  const v0 = VERTICALS[initialVertical];
  const [vertical, setVertical] = useState<VerticalId>(initialVertical);
  const [palette, setPalette] = useState<PaletteId>(settings.palette && settings.palette in PALETTES ? settings.palette : v0.palette);
  const [font, setFont] = useState<FontId>(settings.font && settings.font in FONTS ? settings.font : v0.font);
  const [template, setTemplate] = useState<TemplateId>(settings.template && settings.template in TEMPLATES ? settings.template : v0.template);
  const [aspect, setAspect] = useState<AspectId>(settings.image_aspect && settings.image_aspect in ASPECTS ? settings.image_aspect : v0.aspect);
  const [custom, setCustom] = useState(Boolean(settings.accent));
  const [accent, setAccent] = useState(settings.accent ?? PALETTES[palette].accent);
  const [tagline, setTagline] = useState(settings.tagline ?? '');

  const color = custom && isValidAccent(accent) ? accent : PALETTES[palette].accent;
  const ink = PALETTES[palette].ink;

  function chooseVertical(id: VerticalId) {
    const v = VERTICALS[id];
    setVertical(id);
    setTemplate(v.template); setPalette(v.palette); setFont(v.font); setAspect(v.aspect); setCustom(false);
  }

  return (
    <ActionForm action={action} state={state} className="grid gap-6">
      <label className="flex flex-col gap-1.5">
        <span className="text-[13px] font-medium text-slate-700">Ramo de atividade</span>
        <select name="vertical" value={vertical} onChange={(e) => chooseVertical(e.target.value as VerticalId)}
          className="h-11 rounded-lg border border-line-strong bg-canvas px-3 text-[15px] focus:border-ink focus:outline-none focus:ring-[3px] focus:ring-line">
          {Object.entries(VERTICALS).map(([id, v]) => <option key={id} value={id}>{v.label}</option>)}
        </select>
        <span className="text-xs text-muted">Adapta os textos da loja, o formato das fotografias, o IVA sugerido e a política de devoluções. Ao mudar, aplica o modelo, as cores e as letras recomendados.</span>
      </label>

      <fieldset>
        <Legend hint="Estrutura da página inicial: cabeçalho, destaque e cartões dos produtos">Modelo da loja</Legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {Object.entries(TEMPLATES).map(([id, t]) => (
            <label key={id} className={cn('cursor-pointer rounded-xl border p-3 transition', template === id ? 'border-ink ring-2 ring-ink/10' : 'border-line hover:border-line-strong')}>
              <input type="radio" name="template" value={id} checked={template === id} onChange={() => setTemplate(id as TemplateId)} className="sr-only" />
              <div aria-hidden className="rounded-lg border border-line bg-surface p-2.5"><TemplateSketch id={id as TemplateId} color={color} /></div>
              <span className="mt-2 flex items-center gap-1.5 text-sm font-semibold">
                {t.label}
                {id === VERTICALS[vertical].template && <span className="rounded-full bg-elevated px-1.5 py-0.5 text-[10px] font-medium text-muted">recomendado</span>}
              </span>
              <span className="block text-xs text-muted">{t.detail}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <div className="grid gap-6">
          <fieldset>
            <Legend>Cores</Legend>
            <div className="flex flex-wrap gap-2">
              {Object.entries(PALETTES).map(([id, p]) => (
                <label key={id} title={p.label} className={cn('flex cursor-pointer flex-col items-center gap-1 rounded-xl border p-2 text-[11px] font-medium transition',
                  palette === id && !custom ? 'border-ink ring-2 ring-ink/10' : 'border-line hover:border-line-strong')}>
                  <input type="radio" name="palette" value={id} checked={palette === id} onChange={() => { setPalette(id as PaletteId); setCustom(false); }} className="sr-only" />
                  <span className="flex size-9 items-center justify-center rounded-full" style={{ background: p.accent }}>
                    {palette === id && !custom && <Check className="size-4 text-white" aria-hidden />}
                  </span>
                  {p.label}
                </label>
              ))}
            </div>
            <label className="mt-3 flex flex-wrap items-center gap-3 text-sm">
              <input type="checkbox" name="custom_accent" checked={custom} onChange={(e) => setCustom(e.target.checked)} className="size-4 accent-ink" />
              Usar a cor da minha marca
              {custom && (
                <span className="flex items-center gap-2">
                  <input type="color" value={accent} onChange={(e) => setAccent(e.target.value)} aria-label="Cor da marca" className="h-9 w-12 cursor-pointer rounded border border-line bg-surface" />
                  <input name="accent" value={accent} onChange={(e) => setAccent(e.target.value)} maxLength={7} aria-label="Código da cor"
                    className="h-9 w-24 rounded-lg border border-line-strong bg-canvas px-2 font-mono text-sm uppercase" />
                  {!isValidAccent(accent) && <span className="text-xs text-amber">Demasiado clara para texto branco</span>}
                </span>
              )}
            </label>
          </fieldset>

          <fieldset>
            <Legend>Tipo de letra dos títulos</Legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {Object.entries(FONTS).map(([id, f]) => (
                <label key={id} className={cn('cursor-pointer rounded-xl border p-3 transition', font === id ? 'border-ink ring-2 ring-ink/10' : 'border-line hover:border-line-strong')}>
                  <input type="radio" name="font" value={id} checked={font === id} onChange={() => setFont(id as FontId)} className="sr-only" />
                  <span className="block text-2xl font-bold" style={{ fontFamily: f.css }}>Aa</span>
                  <span className="block text-sm font-semibold">{f.label}</span>
                  <span className="block text-xs text-muted">{f.detail}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <Legend>Formato das fotografias</Legend>
            <div className="grid grid-cols-3 gap-2">
              {Object.entries(ASPECTS).map(([id, a]) => (
                <label key={id} className={cn('flex cursor-pointer items-center gap-3 rounded-xl border p-3 transition max-sm:flex-col max-sm:items-start max-sm:gap-2 max-sm:p-2', aspect === id ? 'border-ink ring-2 ring-ink/10' : 'border-line hover:border-line-strong')}>
                  <input type="radio" name="image_aspect" value={id} checked={aspect === id} onChange={() => setAspect(id as AspectId)} className="sr-only" />
                  <span className={cn('shrink-0 rounded bg-elevated ring-1 ring-line-strong', ASPECT_BOX[id as AspectId])} aria-hidden />
                  <span className="min-w-0"><span className="block text-sm font-semibold max-sm:text-xs">{a.label}</span><span className="block text-xs text-muted">{a.detail}</span></span>
                </label>
              ))}
            </div>
          </fieldset>
        </div>

        {/* Pré-visualização */}
        <div aria-hidden className="h-fit overflow-hidden rounded-2xl border border-line bg-canvas text-ink">
          <div className="bg-[var(--ink)] px-3 py-1.5 text-center text-[10px] text-white" style={{ ['--ink' as string]: ink }}>Pré-visualização</div>
          <div className="p-4" style={{ background: `linear-gradient(135deg, #fff, color-mix(in srgb, ${color} 12%, white))` }}>
            <p className="text-[10px] font-semibold" style={{ color }}>{VERTICALS[vertical].label}</p>
            <p className="mt-1 text-xl font-bold leading-tight" style={{ fontFamily: FONTS[font].css, color: ink }}>{tagline || storeName}</p>
            <span className="mt-3 inline-block rounded-lg px-3 py-2 text-xs font-semibold text-white" style={{ background: ink }}>{VERTICALS[vertical].cta} →</span>
          </div>
          <div className="grid grid-cols-2 gap-2 p-3">
            {[0, 1].map((i) => (
              <div key={i} className="overflow-hidden rounded-lg border border-line bg-surface">
                <div className={cn('relative bg-elevated', ASPECTS[aspect].className)}>
                  {i === 0 && <span className="absolute left-1.5 top-1.5 rounded-full px-1.5 py-0.5 text-[9px] font-bold text-white" style={{ background: color }}>Novidade</span>}
                </div>
                <p className="p-1.5 text-[10px] font-semibold">{VERTICALS[vertical].hints.name}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid gap-4 border-t border-line pt-6">
        <h3 className="text-[15px] font-semibold">Textos da montra</h3>
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium text-slate-700">Slogan (título principal)</span>
          <input name="tagline" value={tagline} onChange={(e) => setTagline(e.target.value)} maxLength={90} placeholder={`Ex.: ${storeName}, feito em Portugal`}
            className="h-11 rounded-lg border border-line-strong bg-canvas px-3 text-[15px] focus:border-ink focus:outline-none focus:ring-[3px] focus:ring-line" />
        </label>
        <TextareaField label="Texto de apresentação" name="hero_text" defaultValue={settings.hero_text ?? ''} rows={3}
          hint="Duas ou três frases: o que vende, o que o distingue, de onde vem. Também é usado no Google (máx. 300)." />
        <Field label="Faixa de anúncio (topo da loja)" name="free_shipping_banner" defaultValue={settings.free_shipping_banner ?? ''}
          placeholder="Envio grátis acima de 50 € · Entregas em 24-48h" hint="Deixe vazio para não mostrar." />
      </div>

      <div className="grid gap-4 border-t border-line pt-6">
        <h3 className="text-[15px] font-semibold">Redes sociais e contacto rápido</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Instagram" name="instagram_url" defaultValue={settings.instagram_url ?? ''} placeholder="https://instagram.com/aminhaloja" />
          <Field label="Facebook" name="facebook_url" defaultValue={settings.facebook_url ?? ''} placeholder="https://facebook.com/aminhaloja" />
          <Field label="TikTok" name="tiktok_url" defaultValue={settings.tiktok_url ?? ''} placeholder="https://tiktok.com/@aminhaloja" />
          <Field label="WhatsApp" name="whatsapp" defaultValue={settings.whatsapp ?? ''} placeholder="912 345 678" inputMode="numeric"
            hint="Mostra um botão de conversa no canto da loja." />
        </div>
      </div>

      <FormMessage state={state} />
      <div><SubmitButton>Guardar aparência</SubmitButton></div>
    </ActionForm>
  );
}
