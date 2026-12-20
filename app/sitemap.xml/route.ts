import { sitemapForHost } from '@/lib/seo';

// /sitemap.xml num domínio próprio (na plataforma cada loja tem /<slug>/sitemap.xml).
export async function GET(request: Request) {
  return sitemapForHost(request.headers.get('host') ?? '');
}

// Gerado a cada pedido (lojas, produtos e domínios mudam).
export const dynamic = 'force-dynamic';
