'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { EMAIL_RE, type ActionState } from '@/lib/auth';
import { afterSignIn, anonymousId, currentCustomer, requestStoreUrl, safeStoreNext, showDevLinks, trustedStoreUrl } from '@/lib/customer-auth';
import { canSendEmail, sendAccountEmail } from '@/lib/email';
import { COUNTRIES } from '@/lib/countries';
import { UUID_RE } from '@/lib/painel';
import { clientIp, rateLimit, TOO_MANY_REQUESTS } from '@/lib/rate-limit';
import { getStoreBySlug, storeBase } from '@/lib/stores';
import { isSupabaseConfigured } from '@/lib/supabase';
import { adminClient, serverClient } from '@/lib/supabase-server';

// Contas de cliente da loja. A conta é da plataforma (serve em todas as lojas), mas cada loja
// só vê a sua ficha de cliente e as suas encomendas.

async function loadStore(slug: string) {
  if (!isSupabaseConfigured) throw new Error('As contas precisam da base de dados (modo demonstração).');
  const store = await getStoreBySlug(slug);
  if (!store) throw new Error('Loja não encontrada.');
  return { store, base: await storeBase(store.slug) };
}

const field = (form: FormData, name: string, max = 200) => String(form.get(name) ?? '').trim().slice(0, max);

export async function signIn(slug: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const email = field(form, 'email').toLowerCase();
  const password = String(form.get('password') ?? '');
  if (!EMAIL_RE.test(email) || !password) return { error: 'Indique o e-mail e a palavra-passe.', email };
  const ip = await clientIp();
  if (!(await rateLimit(`conta:in:ip:${ip}`, 30, 600)) || !(await rateLimit(`conta:in:${ip}:${email}`, 10, 600))) {
    return { error: TOO_MANY_REQUESTS, email };
  }
  const { store, base } = await loadStore(slug);

  const db = await serverClient();
  const anon = await anonymousId(db);
  const { error } = await db.auth.signInWithPassword({ email, password });
  if (error) {
    return error.code === 'email_not_confirmed'
      ? { error: 'Ainda não confirmou o e-mail. Abra o link que lhe enviámos (veja também o spam).', email }
      : { error: 'E-mail ou palavra-passe incorretos.', email };
  }
  await afterSignIn(db, store.id, anon);
  redirect(safeStoreNext(form.get('next'), base));
}

export async function signUp(slug: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const email = field(form, 'email').toLowerCase();
  const password = String(form.get('password') ?? '');
  const firstName = field(form, 'first_name', 80);
  const lastName = field(form, 'last_name', 80);
  if (!firstName) return { error: 'Indique o seu nome.', email };
  if (!EMAIL_RE.test(email)) return { error: 'Indique um e-mail válido.', email };
  if (password.length < 8) return { error: 'A palavra-passe tem de ter pelo menos 8 caracteres.', email };
  const ip = await clientIp();
  if (!(await rateLimit(`conta:up:ip:${ip}`, 6, 3600)) || !(await rateLimit(`conta:up:email:${email}`, 3, 900))) {
    return { error: TOO_MANY_REQUESTS, email };
  }
  const { store, base } = await loadStore(slug);

  const canEmail = await canSendEmail(store.id);
  if (!canEmail && !showDevLinks()) {
    return { error: 'O registo por e-mail ainda não está disponível nesta loja. Entre com o Google ou compre como convidado.', email };
  }

  // A conta fica por confirmar até a pessoa abrir o link (só então vê encomendas feitas com este e-mail).
  const { data, error } = await adminClient().auth.admin.generateLink({
    type: 'signup', email, password, options: { data: { first_name: firstName, last_name: lastName } },
  });
  if (error) {
    if (error.code === 'email_exists' || /already/i.test(error.message)) {
      return { error: 'Já existe uma conta com este e-mail. Entre ou recupere a palavra-passe.', email };
    }
    if (error.code === 'weak_password') return { error: 'Escolha uma palavra-passe mais forte.', email };
    console.error('[conta] registo:', error.message);
    return { error: 'Não foi possível criar a conta. Tente novamente.', email };
  }

  const next = safeStoreNext(form.get('next'), base);
  const link = `${await trustedStoreUrl(store.slug)}/conta/callback?token_hash=${data.properties.hashed_token}`
    + `&type=${data.properties.verification_type}&next=${encodeURIComponent(next)}`;
  if (canEmail && await sendAccountEmail(store, email, 'confirm', link)) {
    return { ok: `Enviámos um e-mail para ${email}. Abra o link para ativar a conta.` };
  }
  if (showDevLinks()) return { ok: 'Modo de desenvolvimento: o e-mail não foi enviado. Abra este link para confirmar a conta.', link };
  return { error: 'Não foi possível enviar o e-mail de confirmação. Tente daqui a alguns minutos.', email };
}

export async function requestPasswordReset(slug: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const email = field(form, 'email').toLowerCase();
  if (!EMAIL_RE.test(email)) return { error: 'Indique um e-mail válido.', email };
  const ip = await clientIp();
  if (!(await rateLimit(`conta:reset:ip:${ip}`, 6, 3600))) return { error: TOO_MANY_REQUESTS, email };
  const { store, base } = await loadStore(slug);
  const generic = { ok: 'Se existir uma conta com este e-mail, enviámos um link para definir uma nova palavra-passe.' };
  // Limite por destinatário: responde de forma igual para não revelar se a conta existe nem bombardear a caixa de correio.
  if (!(await rateLimit(`conta:reset:email:${email}`, 2, 900))) return generic;

  const { data, error } = await adminClient().auth.admin.generateLink({ type: 'recovery', email });
  if (error) return generic; // não revela se a conta existe
  const link = `${await trustedStoreUrl(store.slug)}/conta/callback?token_hash=${data.properties.hashed_token}`
    + `&type=recovery&next=${encodeURIComponent(`${base}/conta/nova-palavra-passe`)}`;
  if (await sendAccountEmail(store, email, 'recovery', link)) return generic;
  if (showDevLinks()) return { ok: 'Modo de desenvolvimento: o e-mail não foi enviado. Abra este link para definir a palavra-passe.', link };
  return generic;
}

export async function signInWithGoogle(slug: string, form: FormData): Promise<void> {
  const { base } = await loadStore(slug);
  const next = safeStoreNext(form.get('next'), base);
  const db = await serverClient();
  // O regresso tem de ser ao mesmo domínio (o código PKCE fica num cookie deste domínio).
  const { data, error } = await db.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: `${await requestStoreUrl(slug)}/conta/callback?next=${encodeURIComponent(next)}`, queryParams: { prompt: 'select_account' } },
  });
  redirect(error || !data.url ? `${base}/conta/entrar?erro=google` : data.url);
}

export async function setNewPassword(slug: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const password = String(form.get('password') ?? '');
  if (password.length < 8) return { error: 'A palavra-passe tem de ter pelo menos 8 caracteres.' };
  if (password !== form.get('confirm')) return { error: 'As palavras-passe não coincidem.' };
  const { base } = await loadStore(slug);
  const db = await serverClient();
  const { data } = await db.auth.getUser();
  if (!data.user || data.user.is_anonymous) return { error: 'O link expirou. Peça um novo e-mail.' };
  const { error } = await db.auth.updateUser({ password });
  if (error) return { error: error.code === 'same_password' ? 'Escolha uma palavra-passe diferente da atual.' : 'Não foi possível guardar. Tente novamente.' };
  redirect(`${base}/conta/dados?ok=palavra-passe`);
}

export async function signOut(slug: string): Promise<void> {
  const { base } = await loadStore(slug);
  await (await serverClient()).auth.signOut({ scope: 'local' });
  revalidatePath(`/${slug}`, 'layout');
  redirect(base || '/');
}

export async function updateProfile(slug: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const { store } = await loadStore(slug);
  const me = await currentCustomer(store.id);
  if (!me?.customer) return { error: 'Sessão expirada. Entre novamente.' };
  const nif = field(form, 'nif', 40).replace(/\s/g, '');
  if (nif.length > 20) return { error: 'NIF inválido.' };
  const { error } = await me.db.from('customers').update({
    first_name: field(form, 'first_name', 80) || null, last_name: field(form, 'last_name', 80) || null,
    phone: field(form, 'phone', 30) || null, nif: nif || null,
  }).eq('id', me.customer.id);
  if (error) return { error: 'Não foi possível guardar.' };
  revalidatePath(`/${slug}/conta`, 'layout');
  return { ok: 'Dados guardados.' };
}

// Mensagens das funções da BD (código PT001) são para o cliente; o resto fica genérico.
const friendly = (error: { code?: string; message: string } | null, fallback: string) => (error?.code === 'PT001' ? error.message : fallback);

async function customerOf(slug: string) {
  const { store, base } = await loadStore(slug);
  const me = await currentCustomer(store.id);
  return { store, base, me: me?.customer ? me : null };
}

// ---------------------------------------------------------------- Lista de desejos
export async function toggleWishlist(slug: string, productId: string): Promise<{ saved?: boolean; login?: string; error?: string }> {
  if (!UUID_RE.test(productId)) return { error: 'Produto inválido.' };
  const { store, base, me } = await customerOf(slug);
  if (!me) return { login: `${base}/conta/entrar` };
  const { data: existing } = await me.db.from('wishlists').select('id')
    .eq('customer_id', me.customer!.id).eq('product_id', productId).is('deleted_at', null).maybeSingle();
  const { error } = existing
    ? await me.db.from('wishlists').update({ deleted_at: new Date().toISOString() }).eq('id', existing.id)
    : await me.db.from('wishlists').insert({ store_id: store.id, customer_id: me.customer!.id, product_id: productId });
  if (error) return { error: 'Não foi possível guardar. Tente novamente.' };
  revalidatePath(`/${slug}`, 'layout');
  return { saved: !existing };
}

// ---------------------------------------------------------------- Moradas
export async function saveAddress(slug: string, addressId: string | null, _prev: ActionState, form: FormData): Promise<ActionState> {
  const { store, me } = await customerOf(slug);
  if (!me) return { error: 'Sessão expirada. Entre novamente.' };
  const country = field(form, 'country', 2).toUpperCase();
  const address = {
    label: field(form, 'label', 40) || null,
    first_name: field(form, 'first_name', 80), last_name: field(form, 'last_name', 80),
    company: field(form, 'company', 120) || null,
    line1: field(form, 'line1'), line2: field(form, 'line2') || null,
    postal_code: field(form, 'postal_code', 20), city: field(form, 'city', 80),
    country_code: COUNTRIES.some(([c]) => c === country) ? country : 'PT',
    phone: field(form, 'phone', 30) || null,
  };
  if (!address.first_name || !address.last_name || !address.line1 || !address.postal_code || !address.city) {
    return { error: 'Preencha nome, apelido, morada, código postal e localidade.' };
  }
  if (address.country_code === 'PT' && !/^\d{4}-\d{3}$/.test(address.postal_code)) return { error: 'Código postal inválido (formato 1000-001).' };

  const makeDefault = form.get('is_default_shipping') === 'on';
  const customerId = me.customer!.id;
  if (makeDefault) await me.db.from('addresses').update({ is_default_shipping: false }).eq('customer_id', customerId).is('deleted_at', null);
  const { error } = addressId
    ? await me.db.from('addresses').update({ ...address, ...(makeDefault ? { is_default_shipping: true } : {}) }).eq('id', addressId).eq('customer_id', customerId)
    : await me.db.from('addresses').insert({ ...address, store_id: store.id, customer_id: customerId, is_default_shipping: makeDefault });
  if (error) return { error: 'Não foi possível guardar a morada.' };
  revalidatePath(`/${slug}/conta`, 'layout');
  return { ok: 'Morada guardada.' };
}

export async function setDefaultAddress(slug: string, addressId: string): Promise<void> {
  if (!UUID_RE.test(addressId)) return;
  const { me } = await customerOf(slug);
  if (!me) return;
  await me.db.from('addresses').update({ is_default_shipping: false }).eq('customer_id', me.customer!.id).is('deleted_at', null);
  await me.db.from('addresses').update({ is_default_shipping: true }).eq('id', addressId).eq('customer_id', me.customer!.id);
  revalidatePath(`/${slug}/conta`, 'layout');
}

export async function removeAddress(slug: string, addressId: string): Promise<void> {
  if (!UUID_RE.test(addressId)) return;
  const db = await serverClient();
  await db.from('addresses').update({ deleted_at: new Date().toISOString(), is_default_shipping: false }).eq('id', addressId); // RLS: só as suas
  revalidatePath(`/${slug}/conta`, 'layout');
}

// ---------------------------------------------------------------- Encomendas
type OrderItem = { variant_id: string | null; quantity: number };

/** "Comprar novamente": põe no cesto os artigos da encomenda que ainda estão à venda. */
export async function buyAgain(slug: string, orderId: string, _prev: ActionState): Promise<ActionState> {
  if (!UUID_RE.test(orderId)) return { error: 'Encomenda inválida.' };
  const { store, base, me } = await customerOf(slug);
  if (!me) return { error: 'Sessão expirada. Entre novamente.' };
  const { data } = await me.db.rpc('my_order', { p_order_id: orderId });
  const items = ((data as { items?: OrderItem[] } | null)?.items ?? []).filter((i) => i.variant_id);
  let added = 0;
  for (const i of items) {
    const { error } = await me.db.rpc('cart_set_item', { p_store_id: store.id, p_variant_id: i.variant_id, p_quantity: i.quantity, p_mode: 'add' });
    if (!error) added++;
  }
  if (!added) return { error: 'Estes artigos já não estão disponíveis.' };
  revalidatePath(`/${slug}`, 'layout');
  redirect(`${base}/carrinho`);
}

export async function submitReview(slug: string, productId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  if (!UUID_RE.test(productId)) return { error: 'Produto inválido.' };
  const { store, me } = await customerOf(slug);
  if (!me) return { error: 'Sessão expirada. Entre novamente.' };
  const { error } = await me.db.rpc('review_submit', {
    p_store_id: store.id, p_product_id: productId, p_rating: Number(form.get('rating')),
    p_title: field(form, 'title', 120), p_body: field(form, 'body', 2000),
  });
  if (error) return { error: friendly(error, 'Não foi possível enviar a avaliação.') };
  revalidatePath(`/${slug}/conta`, 'layout');
  return { ok: 'Obrigado! A sua avaliação fica visível depois de a loja a aprovar.' };
}

// ---------------------------------------------------------------- Privacidade (RGPD)
export async function setNewsletter(slug: string, granted: boolean): Promise<void> {
  const { store, me } = await customerOf(slug);
  if (!me) return;
  await me.db.from('consents').insert({
    store_id: store.id, user_id: me.user.id, type: 'newsletter', granted, policy_version: '2026-10', source: 'conta',
  });
  revalidatePath(`/${slug}/conta`, 'layout');
}

export async function eraseMyData(slug: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  if (field(form, 'confirm').toUpperCase() !== 'APAGAR') return { error: 'Escreva APAGAR para confirmar.' };
  const { store, base, me } = await customerOf(slug);
  if (!me) return { error: 'Sessão expirada. Entre novamente.' };
  const { error } = await me.db.rpc('customer_erase', { p_store_id: store.id });
  if (error) return { error: friendly(error, 'Não foi possível apagar os dados. Contacte a loja.') };
  await me.db.auth.signOut({ scope: 'local' });
  revalidatePath(`/${slug}`, 'layout');
  redirect(`${base || '/'}?dados=apagados`);
}
