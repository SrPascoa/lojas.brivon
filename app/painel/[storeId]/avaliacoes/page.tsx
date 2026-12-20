import { revalidatePath } from 'next/cache';
import Link from 'next/link';
import { MiniSubmit } from '@/components/form-ui';
import { Badge, Card, EmptyState, PageHeader, Tabs } from '@/components/painel/ui';
import { formatDate, getStoreContext, requirePermission } from '@/lib/painel';

type Review = {
  id: string; rating: number; title: string | null; body: string | null; status: string; created_at: string; order_id: string | null;
  products: { id: string; name: string } | null; customers: { first_name: string | null; last_name: string | null; email: string } | null;
};

async function moderate(storeId: string, reviewId: string, status: 'approved' | 'rejected') {
  'use server';
  const { db, user } = await getStoreContext(storeId);
  await db.from('reviews').update({ status, moderated_by: user.id, moderated_at: new Date().toISOString() })
    .eq('id', reviewId).eq('store_id', storeId);
  revalidatePath(`/painel/${storeId}`, 'layout');
}

export default async function ReviewsPage({ params, searchParams }: {
  params: Promise<{ storeId: string }>; searchParams: Promise<{ estado?: string }>;
}) {
  const { storeId } = await params;
  const { estado = 'pending' } = await searchParams;
  const status = ['pending', 'approved', 'rejected'].includes(estado) ? estado : 'pending';
  const { db } = await requirePermission(storeId, 'catalog');
  const base = `/painel/${storeId}`;

  const [{ data }, { data: all }] = await Promise.all([
    db.from('reviews').select('id, rating, title, body, status, created_at, order_id, products (id, name), customers (first_name, last_name, email)')
      .eq('store_id', storeId).is('deleted_at', null).eq('status', status).order('created_at', { ascending: false }).limit(100),
    db.from('reviews').select('rating, status').eq('store_id', storeId).is('deleted_at', null),
  ]);
  const reviews = (data ?? []) as unknown as Review[];
  const approved = (all ?? []).filter((r) => r.status === 'approved');
  const avg = approved.length ? approved.reduce((s, r) => s + r.rating, 0) / approved.length : 0;
  const pending = (all ?? []).filter((r) => r.status === 'pending').length;

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Avaliações"
        subtitle={approved.length ? `Média ${avg.toLocaleString('pt-PT', { maximumFractionDigits: 1 })} de 5 em ${approved.length} avaliações publicadas` : 'Ainda sem avaliações publicadas'} />
      <Tabs items={[
        { href: `${base}/avaliacoes?estado=pending`, label: `Por moderar (${pending})`, active: status === 'pending' },
        { href: `${base}/avaliacoes?estado=approved`, label: 'Publicadas', active: status === 'approved' },
        { href: `${base}/avaliacoes?estado=rejected`, label: 'Rejeitadas', active: status === 'rejected' },
      ]} />
      {reviews.length === 0 ? <EmptyState title={status === 'pending' ? 'Não há avaliações à espera' : 'Nada para mostrar'} /> : (
        <div className="space-y-3">
          {reviews.map((r) => {
            const who = [r.customers?.first_name, r.customers?.last_name].filter(Boolean).join(' ') || r.customers?.email;
            return (
              <Card key={r.id}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-brivon-orange" aria-label={`${r.rating} de 5 estrelas`}>
                      {'★'.repeat(r.rating)}<span className="text-line-strong">{'★'.repeat(5 - r.rating)}</span>
                    </p>
                    {r.title && <p className="mt-1 font-semibold">{r.title}</p>}
                    {r.body && <p className="mt-1 text-sm text-muted">{r.body}</p>}
                    <p className="mt-2 text-xs text-muted">
                      {who} · {formatDate(r.created_at)} · <Link href={`${base}/produtos/${r.products?.id}`} className="hover:underline">{r.products?.name}</Link>
                      {r.order_id && <Badge tone="bg-emerald-soft text-emerald" className="ml-2">Compra verificada</Badge>}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    {status !== 'approved' && (
                      <form action={moderate.bind(null, storeId, r.id, 'approved')}><MiniSubmit variant="primary">Publicar</MiniSubmit></form>
                    )}
                    {status !== 'rejected' && (
                      <form action={moderate.bind(null, storeId, r.id, 'rejected')}><MiniSubmit variant="danger">Rejeitar</MiniSubmit></form>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
