'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import type { ActionState } from '@/lib/auth';
import { parseCsv } from '@/lib/csv';
import { sendStaffLowStockAlert } from '@/lib/notify';
import { can, getStoreContext, parseEuros, parseOptions, slugify, str, UUID_RE } from '@/lib/painel';

// Todas as escritas passam pelo RLS (gestor de catálogo, admin ou owner) e pelos
// privilégios de coluna (o stock só muda através de movimentos).

const IMAGE_TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/avif': 'avif' };
const TAX_CLASSES = ['normal', 'intermediate', 'reduced', 'exempt'];
const STATUSES = ['draft', 'active', 'archived'];

function refresh(storeId: string) {
  revalidatePath(`/painel/${storeId}`, 'layout');
}

function productFields(form: FormData) {
  const name = str(form, 'name');
  const slug = slugify(str(form, 'slug') || name);
  const tax_class = str(form, 'tax_class');
  const status = str(form, 'status');
  const category_id = str(form, 'category_id');
  if (!name) return { error: 'O nome é obrigatório.' } as const;
  if (!slug) return { error: 'O endereço (slug) é inválido.' } as const;
  if (!TAX_CLASSES.includes(tax_class)) return { error: 'Taxa de IVA inválida.' } as const;
  if (!STATUSES.includes(status)) return { error: 'Estado inválido.' } as const;
  return {
    values: {
      name, slug, tax_class, status,
      brand: str(form, 'brand') || null,
      description: str(form, 'description') || null,
      category_id: UUID_RE.test(category_id) ? category_id : null,
      seo_title: str(form, 'seo_title') || null,
      seo_description: str(form, 'seo_description') || null,
    },
  } as const;
}

function variantFields(form: FormData) {
  const sku = str(form, 'sku').toUpperCase();
  const price = parseEuros(form.get('price'));
  // Regra Omnibus: a loja só indica que quer anunciar a promoção; a BD põe como preço riscado
  // o mais baixo dos 30 dias anteriores (ou nenhum, se o preço não baixou). Ver migration 0017.
  const promo = form.get('promo') === 'on';
  const weight = Number(str(form, 'weight_g') || 0);
  if (!sku) return { error: 'O SKU é obrigatório.' } as const;
  if (price == null) return { error: 'Preço inválido (ex.: 49,90).' } as const;
  if (!Number.isInteger(weight) || weight < 0) return { error: 'Peso inválido (gramas).' } as const;
  return {
    values: {
      sku, price_cents: price, compare_at_price_cents: promo ? price + 1 : null, weight_g: weight,
      options: parseOptions(str(form, 'options')),
      low_stock_threshold: Math.max(0, Number(str(form, 'low_stock_threshold') || 3) || 0),
    },
  } as const;
}

function dbError(code: string | undefined, fallback: string, message?: string): string {
  if (code === 'PT001' && message) return message;
  if (code === '23505') return 'Já existe um registo com esse SKU ou endereço nesta loja.';
  if (code === '42501') return 'Sem permissão para esta operação.';
  if (code === '23514') return 'Valores inválidos.';
  return fallback;
}

export async function createProduct(storeId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const { db, user } = await getStoreContext(storeId);
  const p = productFields(form);
  if ('error' in p) return { error: p.error };
  const v = variantFields(form);
  if ('error' in v) return { error: v.error };
  const stock = Number(str(form, 'stock') || 0);
  if (!Number.isInteger(stock) || stock < 0) return { error: 'Stock inicial inválido.' };

  const { data: product, error } = await db.from('products')
    .insert({ ...p.values, store_id: storeId, published_at: p.values.status === 'active' ? new Date().toISOString() : null })
    .select('id').single();
  if (error) return { error: dbError(error.code, 'Não foi possível criar o produto.', error.message) };

  const { data: variant, error: vErr } = await db.from('product_variants')
    .insert({ ...v.values, store_id: storeId, product_id: product.id }).select('id').single();
  if (vErr) return { error: dbError(vErr.code, 'Produto criado, mas a variante falhou.') };
  if (stock > 0) {
    await db.from('inventory_movements').insert({
      store_id: storeId, variant_id: variant.id, reason: 'restock', quantity: stock, note: 'Stock inicial', created_by: user.id,
    });
  }
  refresh(storeId);
  redirect(`/painel/${storeId}/produtos/${product.id}?criado=1`);
}

export async function updateProduct(storeId: string, productId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const { db } = await getStoreContext(storeId);
  const p = productFields(form);
  if ('error' in p) return { error: p.error };
  const { data: current } = await db.from('products').select('published_at').eq('id', productId).maybeSingle();
  const { data, error } = await db.from('products')
    .update({ ...p.values, published_at: p.values.status === 'active' ? current?.published_at ?? new Date().toISOString() : current?.published_at ?? null })
    .eq('id', productId).eq('store_id', storeId).select('id');
  if (error) return { error: dbError(error.code, 'Não foi possível guardar.') };
  if (!data?.length) return { error: 'Sem permissão para editar este produto.' };
  refresh(storeId);
  return { ok: 'Produto guardado.' };
}

export async function deleteProduct(storeId: string, productId: string): Promise<void> {
  const { db } = await getStoreContext(storeId);
  await db.from('products').update({ deleted_at: new Date().toISOString(), status: 'archived' })
    .eq('id', productId).eq('store_id', storeId);
  refresh(storeId);
  redirect(`/painel/${storeId}/produtos`);
}

export async function addVariant(storeId: string, productId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const { db, user } = await getStoreContext(storeId);
  const v = variantFields(form);
  if ('error' in v) return { error: v.error };
  const stock = Number(str(form, 'stock') || 0);
  if (!Number.isInteger(stock) || stock < 0) return { error: 'Stock inicial inválido.' };
  const { data, error } = await db.from('product_variants')
    .insert({ ...v.values, store_id: storeId, product_id: productId }).select('id').single();
  if (error) return { error: dbError(error.code, 'Não foi possível adicionar a variante.') };
  if (stock > 0) {
    await db.from('inventory_movements').insert({
      store_id: storeId, variant_id: data.id, reason: 'restock', quantity: stock, note: 'Stock inicial', created_by: user.id,
    });
  }
  refresh(storeId);
  return { ok: 'Variante adicionada.' };
}

export async function updateVariant(storeId: string, variantId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const { db } = await getStoreContext(storeId);
  const v = variantFields(form);
  if ('error' in v) return { error: v.error };
  const { data, error } = await db.from('product_variants')
    .update({ ...v.values, is_active: form.get('is_active') === 'on' })
    .eq('id', variantId).eq('store_id', storeId).select('id, compare_at_price_cents, price_prior_cents');
  if (error) return { error: dbError(error.code, 'Não foi possível guardar a variante.') };
  if (!data?.length) return { error: 'Sem permissão.' };
  refresh(storeId);
  if (v.values.compare_at_price_cents && !data[0].compare_at_price_cents) {
    return { error: 'Guardado, mas sem preço riscado: pela regra Omnibus, só pode anunciar desconto se o preço ficar abaixo do mais baixo dos 30 dias anteriores.' };
  }
  return { ok: data[0].compare_at_price_cents ? `Guardado. Preço riscado: ${(data[0].compare_at_price_cents / 100).toFixed(2).replace('.', ',')} € (o mais baixo dos 30 dias anteriores).` : 'Guardado.' };
}

export async function deleteVariant(storeId: string, variantId: string): Promise<void> {
  const { db } = await getStoreContext(storeId);
  await db.from('product_variants').update({ deleted_at: new Date().toISOString(), is_active: false })
    .eq('id', variantId).eq('store_id', storeId);
  refresh(storeId);
}

// Entradas e acertos de stock (o trigger aplica-os e impede stock negativo).
export async function adjustStock(storeId: string, variantId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const { db, user } = await getStoreContext(storeId);
  const mode = str(form, 'mode');
  const qty = Number(str(form, 'quantity'));
  if (!Number.isInteger(qty) || qty <= 0) return { error: 'Indique uma quantidade inteira positiva.' };
  const reason = mode === 'remove' ? 'adjustment' : mode === 'return' ? 'return' : mode === 'restock' ? 'restock' : null;
  if (!reason) return { error: 'Tipo de movimento inválido.' };
  const { error } = await db.from('inventory_movements').insert({
    store_id: storeId, variant_id: variantId, reason, quantity: mode === 'remove' ? -qty : qty,
    note: str(form, 'note') || null, created_by: user.id,
  });
  if (error?.code === 'P0002') return { error: 'Não há stock suficiente para retirar essa quantidade (há unidades reservadas ou o stock não chega).' };
  if (error) return { error: dbError(error.code, 'Não foi possível registar o movimento.') };
  if (mode === 'remove') after(() => sendStaffLowStockAlert(storeId, variantId));
  refresh(storeId);
  return { ok: 'Stock atualizado.' };
}

export async function uploadImages(storeId: string, productId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const { db } = await getStoreContext(storeId);
  const files = form.getAll('images').filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) return { error: 'Escolha pelo menos uma imagem.' };
  if (files.length > 8) return { error: 'No máximo 8 imagens de cada vez.' };
  const { count } = await db.from('product_images').select('id', { count: 'exact', head: true })
    .eq('product_id', productId).is('deleted_at', null);
  let position = count ?? 0;
  for (const [i, file] of files.entries()) {
    const ext = IMAGE_TYPES[file.type];
    if (!ext) return { error: `"${file.name}": use PNG, JPG, WebP ou AVIF.` };
    if (file.size > 5 * 1024 * 1024) return { error: `"${file.name}" tem mais de 5 MB.` };
    const path = `${storeId}/products/${productId}/${Date.now()}-${i}.${ext}`;
    const up = await db.storage.from('store-assets').upload(path, file, { contentType: file.type });
    if (up.error) return { error: 'Sem permissão para carregar imagens nesta loja.' };
    const { error } = await db.from('product_images').insert({
      store_id: storeId, product_id: productId, storage_path: path, alt: str(form, 'alt'), position: position++,
    });
    if (error) return { error: dbError(error.code, 'A imagem foi carregada mas não ficou associada ao produto.') };
  }
  refresh(storeId);
  return { ok: files.length === 1 ? 'Imagem adicionada.' : `${files.length} imagens adicionadas.` };
}

export async function removeImage(storeId: string, imageId: string): Promise<void> {
  const { db } = await getStoreContext(storeId);
  await db.from('product_images').update({ deleted_at: new Date().toISOString() }).eq('id', imageId).eq('store_id', storeId);
  refresh(storeId);
}

// Coloca a imagem em primeiro lugar (imagem principal) e renumera as restantes.
export async function makeMainImage(storeId: string, productId: string, imageId: string): Promise<void> {
  const { db } = await getStoreContext(storeId);
  const { data } = await db.from('product_images').select('id').eq('product_id', productId).is('deleted_at', null).order('position');
  const ids = [imageId, ...(data ?? []).map((r) => r.id).filter((id) => id !== imageId)];
  await Promise.all(ids.map((id, position) => db.from('product_images').update({ position }).eq('id', id).eq('store_id', storeId)));
  refresh(storeId);
}

// ---------------------------------------------------------------------------- Categorias
export async function createCategory(storeId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const { db } = await getStoreContext(storeId);
  const name = str(form, 'name');
  if (!name) return { error: 'Indique o nome da categoria.' };
  const { error } = await db.from('categories').insert({ store_id: storeId, name, slug: slugify(name) });
  if (error) return { error: dbError(error.code, 'Não foi possível criar a categoria.') };
  refresh(storeId);
  return { ok: `Categoria "${name}" criada.` };
}

export async function renameCategory(storeId: string, categoryId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const { db } = await getStoreContext(storeId);
  const name = str(form, 'name');
  if (!name) return { error: 'Nome obrigatório.' };
  const { error } = await db.from('categories').update({ name, is_active: form.get('is_active') === 'on' })
    .eq('id', categoryId).eq('store_id', storeId);
  if (error) return { error: dbError(error.code, 'Não foi possível guardar.') };
  refresh(storeId);
  return { ok: 'Guardado.' };
}

export async function deleteCategory(storeId: string, categoryId: string): Promise<void> {
  const { db } = await getStoreContext(storeId);
  await db.from('products').update({ category_id: null }).eq('category_id', categoryId).eq('store_id', storeId);
  await db.from('categories').update({ deleted_at: new Date().toISOString() }).eq('id', categoryId).eq('store_id', storeId);
  refresh(storeId);
}

// ---------------------------------------------------------------------------- Importação CSV
const STATUS_MAP: Record<string, string> = {
  active: 'active', ativo: 'active', publicada: 'active', publicado: 'active',
  draft: 'draft', rascunho: 'draft',
  archived: 'archived', arquivado: 'archived', arquivada: 'archived',
};
const TAX_MAP: Record<string, string> = {
  normal: 'normal', '23': 'normal', '23%': 'normal',
  intermediate: 'intermediate', intermedia: 'intermediate', intermedio: 'intermediate', '13': 'intermediate', '13%': 'intermediate',
  reduced: 'reduced', reduzida: 'reduced', reduzido: 'reduced', '6': 'reduced', '6%': 'reduced',
  exempt: 'exempt', isento: 'exempt', isenta: 'exempt', '0': 'exempt', '0%': 'exempt',
};

export async function importProductsCsv(storeId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const { db, user, role } = await getStoreContext(storeId);
  if (!can(role, 'catalog')) return { error: 'Sem permissão para importar produtos.' };

  const file = form.get('file');
  if (!(file instanceof File) || file.size === 0) return { error: 'Escolha um ficheiro CSV.' };
  if (file.size > 2 * 1024 * 1024) return { error: 'O ficheiro CSV não pode ter mais de 2 MB.' };

  const { headers, rows } = parseCsv(await file.text());
  if (!headers.includes('sku') || !(headers.includes('preco') || headers.includes('price'))) {
    return { error: 'O CSV tem de ter pelo menos as colunas "sku", "nome" e "preco". Descarregue o modelo para ver o formato.' };
  }
  if (rows.length === 0) return { error: 'O ficheiro não tem linhas de dados.' };
  if (rows.length > 500) return { error: 'Importe no máximo 500 linhas de cada vez.' };

  const [{ data: cats }, { data: prods }, { data: vars }] = await Promise.all([
    db.from('categories').select('id, name').eq('store_id', storeId).is('deleted_at', null),
    db.from('products').select('id, slug').eq('store_id', storeId).is('deleted_at', null),
    db.from('product_variants').select('id, sku, product_id, stock_on_hand, stock_reserved').eq('store_id', storeId).is('deleted_at', null),
  ]);

  const catByName = new Map((cats ?? []).map((c) => [c.name.trim().toLowerCase(), c.id as string]));
  const prodBySlug = new Map((prods ?? []).map((p) => [p.slug as string, p.id as string]));
  const varBySku = new Map((vars ?? []).map((v) => [(v.sku as string).toUpperCase(), v]));

  let createdProducts = 0;
  let createdVariants = 0;
  let updatedVariants = 0;
  const errors: string[] = [];

  for (const row of rows) {
    const d = row.data;
    const sku = (d.sku ?? '').trim().toUpperCase();
    const name = (d.nome ?? d.name ?? d.produto ?? '').trim();
    const price = parseEuros(d.preco ?? d.price ?? '');
    if (!sku || price == null) {
      errors.push(`Linha ${row.line}: SKU ou preço inválido.`);
      continue;
    }

    const status = STATUS_MAP[(d.estado ?? d.status ?? 'active').toLowerCase()] ?? 'active';
    const tax_class = TAX_MAP[(d.iva ?? d.tax_class ?? 'normal').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')] ?? 'normal';
    const promo = ['sim', 'yes', 'true', '1'].includes((d.promocao ?? d.promo ?? '').toLowerCase());
    const weight = Math.max(0, Math.floor(Number(d.peso_g ?? d.weight_g ?? 0) || 0));
    const threshold = Math.max(0, Math.floor(Number(d.alerta_stock ?? d.low_stock_threshold ?? 3) || 0));
    const options = parseOptions(d.opcoes ?? d.options ?? '');
    const rawStock = (d.stock ?? '').trim();
    const targetStock = rawStock !== '' && /^\d+$/.test(rawStock) ? Number(rawStock) : null;

    let category_id: string | null = null;
    const catName = (d.categoria ?? d.category ?? '').trim();
    if (catName) {
      const key = catName.toLowerCase();
      category_id = catByName.get(key) ?? null;
      if (!category_id) {
        const { data: createdCat } = await db.from('categories')
          .insert({ store_id: storeId, name: catName, slug: slugify(catName) || `cat-${Date.now()}` })
          .select('id').maybeSingle();
        if (createdCat?.id) {
          category_id = createdCat.id;
          catByName.set(key, createdCat.id);
        }
      }
    }

    const existingVar = varBySku.get(sku);
    if (existingVar) {
      const { error: uErr } = await db.from('product_variants').update({
        price_cents: price, compare_at_price_cents: promo ? price + 1 : null,
        weight_g: weight, options, low_stock_threshold: threshold, is_active: true,
      }).eq('id', existingVar.id).eq('store_id', storeId);
      if (uErr) { errors.push(`Linha ${row.line} (${sku}): não foi possível atualizar a variante.`); continue; }

      if (name) {
        await db.from('products').update({
          name, status, tax_class,
          ...(category_id ? { category_id } : {}),
          ...(d.marca || d.brand ? { brand: (d.marca ?? d.brand).trim() } : {}),
          ...(d.descricao || d.description ? { description: (d.descricao ?? d.description).trim() } : {}),
        }).eq('id', existingVar.product_id).eq('store_id', storeId);
      }

      if (targetStock !== null) {
        const currentAvailable = Math.max(0, existingVar.stock_on_hand - existingVar.stock_reserved);
        const delta = targetStock - currentAvailable;
        if (delta !== 0) {
          await db.from('inventory_movements').insert({
            store_id: storeId, variant_id: existingVar.id, reason: delta > 0 ? 'restock' : 'adjustment',
            quantity: delta, note: 'Importação CSV', created_by: user.id,
          });
          existingVar.stock_on_hand += delta;
        }
      }
      updatedVariants++;
      continue;
    }

    if (!name) {
      errors.push(`Linha ${row.line} (${sku}): indique o nome do produto para criar um SKU novo.`);
      continue;
    }
    const slug = slugify((d.slug ?? '').trim() || name);
    if (!slug) {
      errors.push(`Linha ${row.line} (${sku}): nome/slug inválido.`);
      continue;
    }

    let productId = prodBySlug.get(slug);
    if (!productId) {
      const { data: prod, error: pErr } = await db.from('products').insert({
        store_id: storeId, name, slug, status, tax_class, category_id,
        brand: (d.marca ?? d.brand ?? '').trim() || null,
        description: (d.descricao ?? d.description ?? '').trim() || null,
        published_at: status === 'active' ? new Date().toISOString() : null,
      }).select('id').maybeSingle();
      if (pErr || !prod) { errors.push(`Linha ${row.line} (${sku}): não foi possível criar o produto "${name}".`); continue; }
      productId = prod.id;
      prodBySlug.set(slug, prod.id);
      createdProducts++;
    }

    const { data: newVar, error: vErr } = await db.from('product_variants').insert({
      store_id: storeId, product_id: productId, sku, price_cents: price,
      compare_at_price_cents: promo ? price + 1 : null, weight_g: weight, options, low_stock_threshold: threshold,
    }).select('id').maybeSingle();
    if (vErr || !newVar) { errors.push(`Linha ${row.line} (${sku}): não foi possível criar a variante.`); continue; }

    const initStock = targetStock ?? 0;
    if (initStock > 0) {
      await db.from('inventory_movements').insert({
        store_id: storeId, variant_id: newVar.id, reason: 'restock', quantity: initStock, note: 'Importação CSV', created_by: user.id,
      });
    }
    varBySku.set(sku, { id: newVar.id, sku, product_id: productId, stock_on_hand: initStock, stock_reserved: 0 });
    createdVariants++;
  }

  refresh(storeId);
  const summary = `Importação concluída: ${createdProducts} produto(s) novo(s), ${createdVariants} variante(s) criada(s) e ${updatedVariants} atualizada(s).`;
  if (errors.length && createdVariants + updatedVariants === 0) {
    return { error: errors.slice(0, 5).join(' ') };
  }
  return { ok: errors.length ? `${summary} Avisos (${errors.length}): ${errors.slice(0, 3).join(' ')}` : summary };
}
