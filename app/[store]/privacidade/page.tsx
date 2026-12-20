import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { LegalPage, Privacy } from '@/components/store/legal';
import { getStoreBySlug } from '@/lib/stores';

export const metadata: Metadata = { title: 'Política de Privacidade' };

export default async function Page({ params }: { params: Promise<{ store: string }> }) {
  const store = await getStoreBySlug((await params).store);
  if (!store) notFound();
  return <LegalPage title="Política de Privacidade"><Privacy store={store} /></LegalPage>;
}
