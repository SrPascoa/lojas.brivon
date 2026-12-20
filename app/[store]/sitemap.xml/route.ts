import { sitemapFor } from '@/lib/seo';
import { getStoreBySlug } from '@/lib/stores';

// loja.brivon.pt/<slug>/sitemap.xml
export async function GET(_request: Request, { params }: { params: Promise<{ store: string }> }) {
  const store = await getStoreBySlug((await params).store);
  return store ? sitemapFor(store) : new Response('Não encontrado', { status: 404 });
}

// Gerado a cada pedido (lojas, produtos e domínios mudam).
export const dynamic = 'force-dynamic';
