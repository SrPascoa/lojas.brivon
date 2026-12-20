import { NextResponse, type NextRequest } from 'next/server';
import { currentCustomer } from '@/lib/customer-auth';
import { getStoreBySlug } from '@/lib/stores';
import { isSupabaseConfigured } from '@/lib/supabase';

// RGPD: descarregar os dados do cliente nesta loja (ficheiro JSON).
export async function GET(_request: NextRequest, { params }: { params: Promise<{ store: string }> }) {
  const store = await getStoreBySlug((await params).store);
  if (!store || !isSupabaseConfigured) return new NextResponse('Não encontrado', { status: 404 });
  const me = await currentCustomer(store.id);
  if (!me) return new NextResponse('Sessão necessária', { status: 401 });
  const { data, error } = await me.db.rpc('my_data_export', { p_store_id: store.id });
  if (error || !data) return new NextResponse('Sem dados para exportar', { status: 404 });
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="dados-${store.slug.toLowerCase()}.json"`,
      'Cache-Control': 'no-store',
    },
  });
}
