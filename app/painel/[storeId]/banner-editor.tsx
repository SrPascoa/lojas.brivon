'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { ActionForm, FormMessage, SubmitButton } from '@/components/form-ui';
import { assetUrl } from '@/lib/supabase';
import type { FeaturedCard } from '@/lib/product-display';
import { PROMO_COLORS, type HomeBanner, type SideCards, type TemplateParts } from '@/lib/verticals';
import { StoreHero } from '@/components/store/store-hero';
import { HeroViewport } from './hero-viewport';
import { saveBanner } from './banner-actions';

const control = 'w-full rounded-lg border border-line-strong bg-canvas px-3 py-2 text-base';
type HeroData = Pick<React.ComponentProps<typeof StoreHero>, 'picks' | 'base' | 'maxDiscount' | 'saleCount' | 'rating'>;
type Props = {
  storeId: string; saved: HomeBanner;
  defaults: HomeBanner; categories?: { slug: string; name: string }[];
  variant: TemplateParts['hero'];
} & ({ kind: 'main_banner'; hero: HeroData; featuredChoices: FeaturedCard[]; themeStyle: React.CSSProperties } | { kind: 'promo_banner'; saleCount: number });

export function BannerEditor(props: Props) {
  const { kind, storeId, saved, defaults, categories, variant } = props;
  const main = kind === 'main_banner';
  const [state, action] = useActionState(saveBanner.bind(null, storeId, kind), {});
  const [draft, setDraft] = useState(saved);
  const cards = draft.sideCards ?? {};
  function changeCards(values: Partial<SideCards>) {
    setDraft((previous) => ({ ...previous, sideCards: { ...previous.sideCards, ...values } }));
  }
  const [mobile, setMobile] = useState(false);
  const [file, setFile] = useState<File>();
  const [automatic, setAutomatic] = useState(false);
  const [localUrl, setLocalUrl] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!file) { setLocalUrl(''); return; }
    const url = URL.createObjectURL(file);
    setLocalUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  useEffect(() => {
    if (!state.ok) return;
    if (input.current) input.current.value = '';
    setFile(undefined);
    setAutomatic(false);
  }, [state]);

  const photo = localUrl || assetUrl((!automatic && saved.image) || defaults.image);
  const title = draft.title || defaults.title;
  const description = draft.description || defaults.description;
  const button = draft.button || defaults.button;
  const showPhoto = photo && (main || !mobile || localUrl || (!automatic && saved.image));

  function textField(name: 'eyebrow' | 'title' | 'description' | 'button', label: string, maxLength: number) {
    const props = { name, maxLength, className: control, placeholder: defaults[name], value: draft[name] ?? '',
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft({ ...draft, [name]: e.target.value }) };
    return <label className="grid gap-1 text-sm">{label}
      {name === 'description' ? <textarea {...props} rows={3} /> : <input {...props} />}
    </label>;
  }

  return (
    <ActionForm action={action} state={state} className="grid gap-4 border-t border-line py-5">
      <h3 className="font-semibold">{main ? 'Banner principal' : 'Banner de promoções'}</h3>
      <label className="grid gap-1 text-sm">Fotografia de campanha
        <input ref={input} type="file" name="photo" accept="image/jpeg,image/png,image/webp,image/avif"
          className={control} onChange={(e) => {
            const selected = e.target.files?.[0];
            const invalid = selected && selected.size > 5 * 1024 * 1024;
            e.target.setCustomValidity(invalid ? 'Escolha uma imagem até 5 MB.' : '');
            if (invalid) e.target.reportValidity();
            setFile(invalid ? undefined : selected);
            setAutomatic(false);
          }} />
        <span className="text-xs text-muted">JPG, PNG, WebP ou AVIF · Até 5 MB</span>
      </label>
      {(saved.image || file) && <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="automatic_photo" checked={automatic} onChange={(e) => {
          setAutomatic(e.target.checked);
          if (input.current) { input.current.value = ''; input.current.setCustomValidity(''); }
          setFile(undefined);
        }} /> Usar a fotografia automática do catálogo
      </label>}
      {textField('eyebrow', main ? 'Etiqueta acima do título' : 'Frase de campanha', 60)}
      {main ? <>
        {textField('title', 'Título', 90)}
        {textField('description', 'Descrição', 300)}
        <div className="grid gap-4 sm:grid-cols-2">
          {textField('button', 'Texto do botão', 45)}
          <label className="grid gap-1 text-sm">Destino do botão
            <select className={control} name="category" defaultValue={saved.category || ''}>
              <option value="">Todos os produtos</option>
              {categories?.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
            </select>
          </label>
        </div>
        {props.kind === 'main_banner' && variant === 'banner' && (
          <fieldset className="grid gap-4 rounded-xl border border-line p-4">
            <legend className="px-1 font-semibold">Cartões ao lado do banner</legend>
            <input type="hidden" name="edit_side_cards" value="1" />
            <div className="grid gap-3">
              <h4 className="text-sm font-semibold">Cartão de promoções</h4>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-sm">Etiqueta da promoção
                  <input className={control} name="promo_label" maxLength={40} placeholder="Promoções"
                    value={cards.promoLabel ?? ''} onChange={(e) => changeCards({ promoLabel: e.target.value })} />
                </label>
                <label className="grid gap-1 text-sm">Cor do cartão
                  <select className={control} name="promo_color" value={cards.promoColor ?? 'red'}
                    onChange={(e) => changeCards({ promoColor: e.target.value as keyof typeof PROMO_COLORS })}>
                    {Object.entries(PROMO_COLORS).map(([id, color]) => <option key={id} value={id}>{color.label}</option>)}
                  </select>
                </label>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="hide_promo" checked={Boolean(cards.hidePromo)}
                  onChange={(e) => changeCards({ hidePromo: e.target.checked })} /> Ocultar cartão de promoções
              </label>
              <p className="text-xs text-muted">O cartão aparece quando há promoções. O desconto e a quantidade acompanham o catálogo.</p>
            </div>
            <div className="grid gap-3 border-t border-line pt-4">
              <h4 className="text-sm font-semibold">Produto em destaque</h4>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-sm">Etiqueta do destaque
                  <input className={control} name="product_label" maxLength={40} placeholder="Em destaque"
                    value={cards.productLabel ?? ''} onChange={(e) => changeCards({ productLabel: e.target.value })} />
                </label>
                <label className="grid gap-1 text-sm">Produto a mostrar
                  <select className={control} name="featured_product" value={cards.productId ?? ''}
                    onChange={(e) => changeCards({ productId: e.target.value })}>
                    <option value="">Seleção automática</option>
                    {props.featuredChoices.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </label>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="hide_product" checked={Boolean(cards.hideProduct)}
                  onChange={(e) => changeCards({ hideProduct: e.target.checked })} /> Ocultar produto em destaque
              </label>
            </div>
          </fieldset>
        )}
      </> : <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="hidden" checked={Boolean(draft.hidden)}
          onChange={(e) => setDraft({ ...draft, hidden: e.target.checked })} /> Ocultar este banner
      </label>}
      <div className="rounded-xl bg-canvas p-3">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <strong>Pré-visualização</strong>
          <div className="flex gap-1">{['Computador', 'Telemóvel'].map((label, i) =>
            <button key={label} type="button" aria-pressed={mobile === Boolean(i)}
              className={mobile === Boolean(i) ? 'rounded bg-ink px-2 py-1 text-white' : 'rounded border border-line px-2 py-1'}
              onClick={() => setMobile(Boolean(i))}>{label}</button>)}</div>
        </div>
        {props.kind === 'main_banner'
          ? <HeroViewport mobile={mobile} themeStyle={props.themeStyle}>
              <StoreHero {...props.hero} sideCards={cards} featured={props.featuredChoices.find((p) => p.id === cards.productId)} variant={variant} title={title ?? ''} text={description}
                eyebrow={draft.eyebrow || defaults.eyebrow || ''} cta={button ?? ''} ctaHref="#produtos"
                promoHref="?promo=1#produtos" campaignImage={localUrl || (!automatic ? saved.image : undefined)} />
            </HeroViewport>
          : draft.hidden || !props.saleCount
          ? <p className="py-4 text-sm text-muted">{draft.hidden ? 'Banner oculto.' : 'O banner aparece quando houver produtos em promoção.'}</p>
          : <div className={`relative isolate mx-auto flex min-h-40 overflow-hidden rounded-xl bg-ink text-white ${mobile ? 'max-w-[320px]' : ''} ${!main && mobile ? 'flex-col' : ''}`}>
            <div className="flex min-w-0 flex-1 flex-col items-start justify-center gap-2 p-4">
              <span className="text-[10px] font-bold uppercase">{draft.eyebrow || defaults.eyebrow}</span>
              <strong className="break-words text-xl">{title}</strong>
              {description && <span className="text-xs">{description}</span>}
              <span className="rounded bg-white px-3 py-1.5 text-xs font-semibold text-ink">{button} →</span>
            </div>
            {showPhoto && <img src={photo} alt="" className={`object-cover ${!main && mobile ? 'h-28 w-full' : 'w-1/2'}`} />}
          </div>}
      </div>
      <FormMessage state={state} />
      <div><SubmitButton>Guardar banner {main ? 'principal' : 'de promoções'}</SubmitButton></div>
    </ActionForm>
  );
}
