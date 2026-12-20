import type { Metadata } from 'next';
import { Heart, MapPin, Package, Star } from 'lucide-react';
import { notFound, redirect } from 'next/navigation';
import { currentCustomer, googleEnabled, safeStoreNext } from '@/lib/customer-auth';
import { getStoreBySlug, storeBase } from '@/lib/stores';
import { isSupabaseConfigured } from '@/lib/supabase';
import { AuthPanel } from '../forms';

export const metadata: Metadata = { title: 'Entrar', robots: { index: false } };

const ERRORS: Record<string, string> = {
  link: 'O link é inválido ou já expirou. Peça um novo.',
  google: 'Não foi possível entrar com o Google. Tente novamente.',
};

const BENEFITS = [
  { icon: Package, title: 'Todas as encomendas num só sítio', text: 'Estado, seguimento do envio e histórico, incluindo as compras feitas como convidado.' },
  { icon: MapPin, title: 'Checkout mais rápido', text: 'Moradas e dados de faturação guardados.' },
  { icon: Heart, title: 'Lista de desejos', text: 'Guarde o que gosta para comprar mais tarde.' },
  { icon: Star, title: 'Avalie o que comprou', text: 'As suas avaliações aparecem como compra verificada.' },
];

export default async function SignInPage({ params, searchParams }: {
  params: Promise<{ store: string }>; searchParams: Promise<{ next?: string; erro?: string; registo?: string }>;
}) {
  const store = await getStoreBySlug((await params).store);
  if (!store) notFound();
  const base = await storeBase(store.slug);
  const { next: rawNext, erro, registo } = await searchParams;
  const next = safeStoreNext(rawNext, base);
  if (!isSupabaseConfigured) {
    return <main className="mx-auto max-w-md px-4 py-16 text-center text-muted">As contas de cliente precisam da base de dados (modo demonstração).</main>;
  }
  if (await currentCustomer(store.id)) redirect(next);

  return (
    <main className="mx-auto grid max-w-[1100px] items-start gap-8 px-4 py-5 sm:gap-10 sm:px-12 sm:py-16 lg:grid-cols-[1fr_440px]">
      <div className="order-2 lg:order-1 lg:pt-4">
        <h1 className="text-2xl font-semibold sm:text-4xl">A sua conta {store.name}</h1>
        <p className="mt-3 max-w-lg text-muted">Entre ou crie conta em segundos, com o seu e-mail ou com o Google.</p>
        <ul className="mt-6 grid gap-5 sm:mt-8 sm:grid-cols-2">
          {BENEFITS.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-emerald-soft text-emerald"><Icon className="size-5" aria-hidden /></span>
              <span><span className="block font-semibold">{title}</span><span className="text-sm text-muted">{text}</span></span>
            </li>
          ))}
        </ul>
      </div>
      <div className="order-1 lg:order-2">
        <AuthPanel slug={store.slug} base={base} next={next} google={await googleEnabled()}
          initialTab={registo ? 'registo' : 'entrar'} initialMessage={erro ? { error: ERRORS[erro] ?? ERRORS.link } : undefined} />
      </div>
    </main>
  );
}
