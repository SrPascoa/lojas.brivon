'use client';

import { useActionState } from 'react';
import { ActionForm, CheckboxField, Field, FormMessage, SelectField, SubmitButton, TextareaField } from '@/components/form-ui';
import type { ActionState } from '@/lib/auth';
import { VERTICALS, type Vertical } from '@/lib/verticals';
import { addVariant, adjustStock, createCategory, createProduct, renameCategory, updateProduct, updateVariant, uploadImages } from './actions';

type Category = { id: string; name: string };
type Product = {
  id: string; name: string; slug: string; brand: string | null; description: string | null; category_id: string | null;
  tax_class: string; status: string; seo_title: string | null; seo_description: string | null;
};
export type VariantInput = {
  id: string; sku: string; options: string; price: string; weight_g: number;
  /** Promoção anunciada (preço riscado legal) e o preço mais baixo dos últimos 30 dias, já formatado. */
  promo: boolean; compare_at: string; lowest30: string;
  low_stock_threshold: number; is_active: boolean;
};

const TAX_OPTIONS = [
  { value: 'normal', label: 'Normal (23% no Continente)' },
  { value: 'intermediate', label: 'Intermédia (13%)' },
  { value: 'reduced', label: 'Reduzida (6%)' },
  { value: 'exempt', label: 'Isento (0%)' },
];
// Exemplos dos campos conforme o ramo da loja (lib/verticals.ts).
type Hints = Vertical['hints'];
const DEFAULT_HINTS = VERTICALS.geral.hints;

const STATUS_OPTIONS = [
  { value: 'active', label: 'Ativo (visível na loja)' },
  { value: 'draft', label: 'Rascunho (escondido)' },
  { value: 'archived', label: 'Arquivado' },
];

function ProductFields({ product, categories, hints = DEFAULT_HINTS, defaultTax = 'normal' }: {
  product?: Product; categories: Category[]; hints?: Hints; defaultTax?: string;
}) {
  return (
    <>
      <Field label="Nome do produto" name="name" defaultValue={product?.name} required placeholder={hints.name} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Marca / origem" name="brand" defaultValue={product?.brand ?? ''} placeholder={hints.brand} />
        <SelectField label="Categoria" name="category_id" defaultValue={product?.category_id ?? ''}
          options={[{ value: '', label: 'Sem categoria' }, ...categories.map((c) => ({ value: c.id, label: c.name }))]} />
      </div>
      <TextareaField label="Descrição" name="description" defaultValue={product?.description ?? ''} rows={5} />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label="Estado" name="status" defaultValue={product?.status ?? 'draft'} options={STATUS_OPTIONS} />
        <SelectField label="IVA" name="tax_class" defaultValue={product?.tax_class ?? defaultTax} options={TAX_OPTIONS}
          hint="Taxa aplicada no checkout conforme a região de expedição. Confirme com o seu contabilista." />
      </div>
      <details className="rounded-lg border border-line px-4 py-3">
        <summary className="-my-3 cursor-pointer py-3 text-sm font-semibold">SEO (Google)</summary>
        <div className="mt-3 grid gap-4">
          <Field label="Endereço do produto" name="slug" defaultValue={product?.slug ?? ''} placeholder="gerado a partir do nome"
            hint="Letras minúsculas, números e hífens." />
          <Field label="Título SEO" name="seo_title" defaultValue={product?.seo_title ?? ''} />
          <TextareaField label="Descrição SEO" name="seo_description" defaultValue={product?.seo_description ?? ''} rows={2} />
        </div>
      </details>
    </>
  );
}

function VariantFields({ v, withStock, hints = DEFAULT_HINTS }: { v?: Partial<VariantInput>; withStock?: boolean; hints?: Hints }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <Field label="SKU" name="sku" defaultValue={v?.sku} required placeholder={hints.sku} />
      <Field label="Preço (IVA incluído)" name="price" defaultValue={v?.price} required prefix="€" inputMode="decimal" placeholder="149,00" />
      <Field label="Opções" name="options" defaultValue={v?.options} placeholder={hints.options} hint={`Opção: valor, separadas por vírgulas. Ex.: ${hints.options}`} />
      <Field label="Peso (gramas)" name="weight_g" defaultValue={String(v?.weight_g ?? 0)} inputMode="numeric" hint="Para calcular portes." />
      <Field label="Alerta de stock baixo" name="low_stock_threshold" defaultValue={String(v?.low_stock_threshold ?? 3)} inputMode="numeric" />
      {withStock && <Field label="Stock inicial" name="stock" defaultValue="0" inputMode="numeric" />}
      {v?.id && (
        <div className="sm:col-span-2 lg:col-span-3">
          <CheckboxField label="Anunciar como promoção (mostrar o preço anterior riscado)" name="promo" defaultChecked={v.promo}
            hint={`Regra Omnibus: o preço riscado é sempre o mais baixo dos 30 dias anteriores à descida, calculado pelo histórico${v.lowest30 ? ` (hoje: ${v.lowest30} €)` : ''}. Baixe o preço e marque esta opção.${v.promo && v.compare_at ? ` Preço riscado atual: ${v.compare_at} €.` : ''}`} />
        </div>
      )}
    </div>
  );
}

export function NewProductForm({ storeId, categories, hints, defaultTax }: { storeId: string; categories: Category[]; hints?: Hints; defaultTax?: string }) {
  const [state, action] = useActionState(createProduct.bind(null, storeId), {});
  return (
    <ActionForm action={action} state={state} className="grid gap-6">
      <section className="grid gap-4 rounded-2xl border border-line bg-surface p-5">
        <h2 className="font-display text-base font-semibold">Produto</h2>
        <ProductFields categories={categories} hints={hints} defaultTax={defaultTax} />
      </section>
      <section className="grid gap-4 rounded-2xl border border-line bg-surface p-5">
        <h2 className="font-display text-base font-semibold">Preço e stock</h2>
        <p className="-mt-2 text-sm text-muted">Primeira variante. Depois de criar o produto pode adicionar mais (outros tamanhos, pesos, cores…).</p>
        <VariantFields withStock hints={hints} />
      </section>
      <FormMessage state={state} />
      <div><SubmitButton>Criar produto</SubmitButton></div>
    </ActionForm>
  );
}

export function EditProductForm({ storeId, product, categories, hints }: { storeId: string; product: Product; categories: Category[]; hints?: Hints }) {
  const [state, action] = useActionState(updateProduct.bind(null, storeId, product.id), {});
  return (
    <ActionForm action={action} state={state} className="grid gap-4">
      <ProductFields product={product} categories={categories} hints={hints} />
      <FormMessage state={state} />
      <div><SubmitButton>Guardar produto</SubmitButton></div>
    </ActionForm>
  );
}

export function VariantForm({ storeId, variant, hints }: { storeId: string; variant: VariantInput; hints?: Hints }) {
  const [state, action] = useActionState(updateVariant.bind(null, storeId, variant.id), {});
  return (
    <ActionForm action={action} state={state} className="grid gap-4">
      <VariantFields v={variant} hints={hints} />
      <CheckboxField label="Variante ativa" name="is_active" defaultChecked={variant.is_active} hint="Desative para deixar de vender sem apagar." />
      <InlineFooter state={state} label="Guardar variante" />
    </ActionForm>
  );
}

export function AddVariantForm({ storeId, productId, hints }: { storeId: string; productId: string; hints?: Hints }) {
  const [state, action] = useActionState(addVariant.bind(null, storeId, productId), {});
  return (
    <ActionForm action={action} state={state} reset className="grid gap-4">
      <VariantFields withStock hints={hints} />
      <InlineFooter state={state} label="Adicionar variante" />
    </ActionForm>
  );
}

export function StockForm({ storeId, variantId }: { storeId: string; variantId: string }) {
  const [state, action] = useActionState(adjustStock.bind(null, storeId, variantId), {});
  return (
    <ActionForm action={action} state={state} reset className="grid gap-3 sm:grid-cols-[1fr_120px_1fr_auto] sm:items-end">
      <SelectField label="Movimento" name="mode" defaultValue="restock" options={[
        { value: 'restock', label: 'Entrada de stock' },
        { value: 'return', label: 'Devolução de cliente' },
        { value: 'remove', label: 'Retirar (quebra, acerto)' },
      ]} />
      <Field label="Quantidade" name="quantity" inputMode="numeric" required placeholder="10" />
      <Field label="Nota" name="note" placeholder="Opcional" />
      <SubmitButton variant="secondary">Registar</SubmitButton>
      <div className="sm:col-span-4"><FormMessage state={state} /></div>
    </ActionForm>
  );
}

export function ImageUploadForm({ storeId, productId }: { storeId: string; productId: string }) {
  const [state, action] = useActionState(uploadImages.bind(null, storeId, productId), {});
  return (
    <ActionForm action={action} state={state} reset className="grid gap-3">
      <Field label="Imagens" name="images" type="file" multiple accept="image/png,image/jpeg,image/webp,image/avif"
        hint="PNG, JPG, WebP ou AVIF, até 5 MB cada." />
      <Field label="Texto alternativo" name="alt" placeholder="Descreva a imagem (acessibilidade e SEO)" />
      <FormMessage state={state} />
      <div><SubmitButton variant="secondary">Carregar imagens</SubmitButton></div>
    </ActionForm>
  );
}

export function NewCategoryForm({ storeId, placeholder = 'Ex.: Novidades' }: { storeId: string; placeholder?: string }) {
  const [state, action] = useActionState(createCategory.bind(null, storeId), {});
  return (
    <ActionForm action={action} state={state} reset className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
      <div className="min-w-60 flex-1"><Field label="Nova categoria" name="name" required placeholder={placeholder} /></div>
      <SubmitButton>Criar</SubmitButton>
      <div className="sm:basis-full"><FormMessage state={state} /></div>
    </ActionForm>
  );
}

export function CategoryRowForm({ storeId, category }: { storeId: string; category: { id: string; name: string; is_active: boolean } }) {
  const [state, action] = useActionState(renameCategory.bind(null, storeId, category.id), {});
  return (
    <ActionForm action={action} state={state} className="flex flex-1 flex-wrap items-center gap-3">
      <input name="name" defaultValue={category.name} aria-label="Nome da categoria"
        className="h-11 min-w-[160px] flex-1 max-sm:basis-full rounded-lg border border-line-strong bg-canvas px-3 text-sm" />
      <label className="flex items-center gap-1.5 text-sm">
        <input type="checkbox" name="is_active" defaultChecked={category.is_active} className="size-4 accent-ink" /> Visível
      </label>
      <SubmitButton variant="secondary">Guardar</SubmitButton>
      {state.error && <span className="text-xs text-red-700">{state.error}</span>}
      {state.ok && <span className="text-xs text-emerald">{state.ok}</span>}
    </ActionForm>
  );
}

function InlineFooter({ state, label }: { state: ActionState; label: string }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <SubmitButton variant="secondary">{label}</SubmitButton>
      {state.error && <span role="alert" className="text-sm text-red-700">{state.error}</span>}
      {state.ok && <span role="status" className="text-sm text-emerald">{state.ok}</span>}
    </div>
  );
}
