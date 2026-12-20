import { NextResponse, type NextRequest } from 'next/server';
import { fromPrice, getStoreBySlug, listProducts, searchProducts, sortedImages } from '@/lib/stores';
import { assetUrl } from '@/lib/supabase';

// Sugestões da pesquisa (enquanto o cliente escreve): até 6 produtos, com imagem e preço.
export async function GET(request: NextRequest, { params }: { params: Promise<{ store: string }> }) {
  const store = await getStoreBySlug((await params).store);
  const q = (request.nextUrl.searchParams.get('q') ?? '').trim().slice(0, 80);
  if (!store || q.length < 2) return NextResponse.json([]);
  const found = searchProducts(await listProducts(store.id), q).slice(0, 6).map((p) => ({
    name: p.name, slug: p.slug, price_cents: fromPrice(p)?.price_cents ?? null,
    image: assetUrl(sortedImages(p)[0]?.storage_path),
  }));
  return NextResponse.json(found, { headers: { 'Cache-Control': 'public, max-age=60' } });
}
