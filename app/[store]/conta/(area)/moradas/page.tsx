import { requireCustomer } from '@/lib/customer-auth';
import { AddressBook } from '../../addresses';
import type { AddressValue } from '../../forms';
import { PageTitle } from '../../ui';

export default async function AddressesPage({ params }: { params: Promise<{ store: string }> }) {
  const me = await requireCustomer((await params).store, '/conta/moradas');
  const { data } = me.customer
    ? await me.db.from('addresses')
      .select('id, label, first_name, last_name, company, line1, line2, postal_code, city, country_code, phone, is_default_shipping')
      .eq('customer_id', me.customer.id).is('deleted_at', null)
      .order('is_default_shipping', { ascending: false }).order('created_at')
    : { data: [] };

  return (
    <>
      <PageTitle title="Moradas" text="A morada principal é escolhida automaticamente no checkout." />
      <AddressBook slug={me.store.slug} addresses={(data ?? []) as (AddressValue & { id: string })[]} />
    </>
  );
}
