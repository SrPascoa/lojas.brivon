import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { LegalPage, Terms } from '@/components/store/legal';
import { getStoreBySlug } from '@/lib/stores';

export const metadata: Metadata = { title: 'Termos e Condições' };

export default async function Page({ params }: { params: Promise<{ store: string }> }) {
  const store = await getStoreBySlug((await params).store);
  if (!store) notFound();
  return <LegalPage title="Termos e Condições"><Terms store={store} /></LegalPage>;
}
