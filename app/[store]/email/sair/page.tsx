import type { Metadata } from 'next';
import { CheckCircle2, MailX } from 'lucide-react';
import { redirect } from 'next/navigation';
import { UUID_RE } from '@/lib/painel';
import { getStoreBySlug, storeBase } from '@/lib/stores';
import { publicClient } from '@/lib/supabase';

export const metadata: Metadata = { title: 'Deixar de receber e-mails', robots: { index: false } };

type Props = { params: Promise<{ store: string }>; searchParams: Promise<{ tipo?: string; c?: string; t?: string; feito?: string }> };

// Descadastro dos lembretes (carrinho e avisos de stock). Pede confirmação com um botão:
// alguns filtros de e-mail abrem os links sozinhos, e isso não pode descadastrar ninguém.
async function unsubscribe(slug: string, tipo: string, c: string, t: string) {
  'use server';
  if (!UUID_RE.test(c) || !UUID_RE.test(t)) return;
  const db = publicClient()!;
  if (tipo === 'stock') await db.rpc('stock_alert_cancel', { p_alert_id: c, p_token: t });
  else await db.rpc('cart_unsubscribe', { p_cart_id: c, p_token: t });
  const base = await storeBase(slug);
  redirect(`${base}/email/sair?feito=1`);
}

export default async function UnsubscribePage({ params, searchParams }: Props) {
  const store = await getStoreBySlug((await params).store);
  const { tipo = 'carrinho', c = '', t = '', feito } = await searchParams;
  return (
    <main className="mx-auto max-w-lg px-4 py-16 text-center">
      {feito ? (
        <>
          <CheckCircle2 className="mx-auto size-12 text-emerald" aria-hidden />
          <h1 className="mt-4 text-2xl font-semibold">Pronto</h1>
          <p className="mt-2 text-muted">Não voltará a receber lembretes{store ? ` da ${store.name}` : ''}. Os e-mails das suas encomendas continuam a chegar.</p>
        </>
      ) : (
        <>
          <MailX className="mx-auto size-12 text-muted" aria-hidden />
          <h1 className="mt-4 text-2xl font-semibold">Deixar de receber lembretes?</h1>
          <p className="mt-2 text-muted">
            {tipo === 'stock' ? 'Cancelamos os avisos de stock pedidos com este e-mail' : 'Deixamos de enviar lembretes de cesto'}{store ? ` da ${store.name}` : ''}.
          </p>
          {store && (
            <form action={unsubscribe.bind(null, store.slug, tipo, c, t)} className="mt-6">
              <button className="rounded-lg bg-ink px-6 py-3 text-sm font-semibold text-white">Sim, deixar de receber</button>
            </form>
          )}
        </>
      )}
    </main>
  );
}
