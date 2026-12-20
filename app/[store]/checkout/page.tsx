import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { currentCustomer } from '@/lib/customer-auth';
import { availablePaymentMethods } from '@/lib/integrations';
import { getStoreBySlug, storeBase } from '@/lib/stores';
import { isSupabaseConfigured } from '@/lib/supabase';
import { storeTheme } from '@/lib/verticals';
import { serverClient } from '@/lib/supabase-server';
import type { Cart } from '../actions';
import { CheckoutForm, type Prefill } from './checkout-form';

export const metadata: Metadata = { title: 'Finalizar compra', robots: { index: false } };

export default async function CheckoutPage({ params }: { params: Promise<{ store: string }> }) {
  const store = await getStoreBySlug((await params).store);
  if (!store) notFound();
  const base = await storeBase(store.slug);
  if (!isSupabaseConfigured) redirect(`${base}/carrinho`);

  const db = await serverClient();
  const [{ data }, me, methods] = await Promise.all([
    db.rpc('cart_get', { p_store_id: store.id }),
    currentCustomer(store.id),
    availablePaymentMethods(store.id),
  ]);
  const cart = data as Cart | null;
  if (!cart || cart.items.length === 0) redirect(`${base}/carrinho`);

  // Cliente com conta: preenche contacto e a morada principal (ou a última usada).
  let prefill: Prefill | null = null;
  if (me) {
    const { data: addr } = me.customer
      ? await me.db.from('addresses').select('first_name, last_name, line1, line2, postal_code, city, country_code')
        .eq('customer_id', me.customer.id).is('deleted_at', null)
        .order('is_default_shipping', { ascending: false }).order('created_at', { ascending: false }).limit(1).maybeSingle()
      : { data: null };
    prefill = {
      email: me.user.email ?? '', phone: me.customer?.phone ?? '', nif: me.customer?.nif ?? '',
      address: addr
        ? { first_name: addr.first_name, last_name: addr.last_name, line1: addr.line1, line2: addr.line2 ?? '', postal_code: addr.postal_code, city: addr.city, country: addr.country_code }
        : { first_name: me.customer?.first_name ?? '', last_name: me.customer?.last_name ?? '', line1: '', line2: '', postal_code: '', city: '', country: 'PT' },
    };
  }

  return (
    <main className="mx-auto max-w-[1100px] px-4 pt-5 pb-8 sm:px-12 sm:pt-8">
      <h1 className="text-2xl font-semibold sm:text-3xl">Finalizar compra</h1>
      <p className="mt-1 text-sm text-muted">Pagamento seguro · IVA incluído · {storeTheme(store.settings).returns.checkout}</p>
      <CheckoutForm
        slug={store.slug}
        base={base}
        cart={cart}
        methods={methods}
        prefill={prefill}
      />
    </main>
  );
}
