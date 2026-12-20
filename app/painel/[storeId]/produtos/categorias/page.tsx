import { Card, EmptyState, LinkButton, PageHeader } from '@/components/painel/ui';
import { MiniSubmit } from '@/components/form-ui';
import { requirePermission } from '@/lib/painel';
import { storeTheme } from '@/lib/verticals';
import { deleteCategory } from '../actions';
import { CategoryRowForm, NewCategoryForm } from '../forms';

export default async function CategoriesPage({ params }: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await params;
  const { db, store } = await requirePermission(storeId, 'catalog');
  const [{ data: categories }, { data: products }] = await Promise.all([
    db.from('categories').select('id, name, is_active').eq('store_id', storeId).is('deleted_at', null).order('position').order('name'),
    db.from('products').select('category_id').eq('store_id', storeId).is('deleted_at', null),
  ]);
  const counts = new Map<string, number>();
  for (const p of products ?? []) if (p.category_id) counts.set(p.category_id, (counts.get(p.category_id) ?? 0) + 1);

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Categorias" subtitle="Organizam o catálogo e os filtros da loja."
        actions={<LinkButton href={`/painel/${storeId}/produtos`} variant="secondary">← Produtos</LinkButton>} />
      <Card className="mb-6"><NewCategoryForm storeId={storeId} placeholder={`Ex.: ${storeTheme(store.settings).vertical.hints.category}`} /></Card>
      <Card title={`${categories?.length ?? 0} categorias`}>
        {!categories?.length ? <EmptyState title="Ainda não há categorias" /> : (
          <ul className="divide-y divide-elevated">
            {categories.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 py-3">
                <CategoryRowForm storeId={storeId} category={c} />
                <span className="text-xs text-muted">{counts.get(c.id) ?? 0} produtos</span>
                <form action={deleteCategory.bind(null, storeId, c.id)}><MiniSubmit variant="danger">Apagar</MiniSubmit></form>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
