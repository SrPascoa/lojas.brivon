import { PageHeader } from '@/components/painel/ui';
import { requirePermission } from '@/lib/painel';
import { storeTheme } from '@/lib/verticals';
import { NewProductForm } from '../forms';

export default async function NewProductPage({ params }: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await params;
  const { db, store } = await requirePermission(storeId, 'catalog');
  const { vertical } = storeTheme(store.settings);
  const { data: categories } = await db.from('categories').select('id, name').eq('store_id', storeId).is('deleted_at', null).order('position');
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Novo produto" subtitle="Depois de criar, pode adicionar imagens e mais variantes." />
      <NewProductForm storeId={storeId} categories={categories ?? []} hints={vertical.hints} defaultTax={vertical.tax} />
    </div>
  );
}
