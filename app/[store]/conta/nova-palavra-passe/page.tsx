import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getStoreBySlug, storeBase } from '@/lib/stores';
import { isSupabaseConfigured } from '@/lib/supabase';
import { serverClient } from '@/lib/supabase-server';
import { NewPasswordForm } from '../forms';

export const metadata: Metadata = { title: 'Nova palavra-passe', robots: { index: false } };

export default async function NewPasswordPage({ params }: { params: Promise<{ store: string }> }) {
  const store = await getStoreBySlug((await params).store);
  if (!store || !isSupabaseConfigured) notFound();
  const base = await storeBase(store.slug);
  const { data } = await (await serverClient()).auth.getUser();
  const signedIn = data.user && !data.user.is_anonymous;

  return (
    <main className="mx-auto max-w-md px-4 py-10 sm:py-16">
      <h1 className="text-3xl font-semibold">Nova palavra-passe</h1>
      <div className="mt-6 rounded-card border border-line bg-surface p-6 sm:p-8">
        {signedIn ? (
          <>
            <p className="mb-4 text-sm text-muted">Conta {data.user!.email}</p>
            <NewPasswordForm slug={store.slug} />
          </>
        ) : (
          <p className="text-sm text-muted">O link expirou ou já foi usado.{' '}
            <Link href={`${base}/conta/entrar`} className="font-semibold text-cobalt hover:underline">Peça um novo</Link>.</p>
        )}
      </div>
    </main>
  );
}
