import 'server-only';
import { isPlatformHost } from './tenant';
import { getStoreByDomain, listCategories, listProducts, listStores, storeOrigin, type Store } from './stores';

// robots.txt e sitemap.xml. Na plataforma (loja.brivon.pt/<slug>) cada loja tem o seu sitemap;
// num domínio próprio servem-se na raiz (/robots.txt, /sitemap.xml) como em qualquer site.

const PRIVATE = ['conta', 'checkout', 'carrinho', 'encomenda/'];
const xml = (s: string) => s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!);
const text = (body: string, type: string) => new Response(body, { headers: { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'public, max-age=3600' } });

export async function robotsFor(host: string): Promise<Response> {
  const hostname = host.toLowerCase().split(':')[0];
  if (!isPlatformHost(hostname)) {
    const store = await getStoreByDomain(hostname);
    if (!store) return text('User-agent: *\nDisallow: /\n', 'text/plain');
    return text(['User-agent: *', 'Allow: /', ...PRIVATE.map((p) => `Disallow: /${p}`), '', `Sitemap: https://${hostname}/sitemap.xml`, ''].join('\n'), 'text/plain');
  }
  // Plataforma: painel e áreas privadas fora dos motores de busca; um sitemap por loja
  // (lojas com domínio próprio são indexadas nesse domínio).
  const site = (process.env.SITE_URL ?? `https://${hostname}`).replace(/\/$/, '');
  const stores = (await listStores()).filter((s) => !s.store_domains?.some((d) => d.is_primary));
  return text([
    'User-agent: *', 'Allow: /',
    'Disallow: /painel', 'Disallow: /developer', 'Disallow: /api/', 'Disallow: /entrar', 'Disallow: /auth/',
    'Disallow: /recuperar-palavra-passe', 'Disallow: /nova-palavra-passe',
    ...PRIVATE.map((p) => `Disallow: /*/${p}`),
    '', ...stores.map((s) => `Sitemap: ${site}/${s.slug}/sitemap.xml`), '',
  ].join('\n'), 'text/plain');
}

export async function sitemapFor(store: Store): Promise<Response> {
  const origin = storeOrigin(store);
  const [products, categories] = await Promise.all([listProducts(store.id), listCategories(store.id)]);
  const withProducts = categories.filter((c) => products.some((p) => p.category_id === c.id));
  const urls: { loc: string; lastmod?: string | null; priority: string }[] = [
    { loc: origin, priority: '1.0' },
    ...withProducts.map((c) => ({ loc: `${origin}?categoria=${encodeURIComponent(c.slug)}`, priority: '0.7' })),
    ...products.map((p) => ({ loc: `${origin}/produto/${encodeURIComponent(p.slug)}`, lastmod: p.published_at, priority: '0.8' })),
    { loc: `${origin}/termos`, priority: '0.2' },
    { loc: `${origin}/privacidade`, priority: '0.2' },
  ];
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${xml(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod.slice(0, 10)}</lastmod>` : ''}<priority>${u.priority}</priority></url>`).join('\n')}
</urlset>
`;
  return text(body, 'application/xml');
}

export async function sitemapForHost(host: string): Promise<Response> {
  const hostname = host.toLowerCase().split(':')[0];
  const store = isPlatformHost(hostname) ? null : await getStoreByDomain(hostname);
  return store ? sitemapFor(store) : new Response('Não encontrado', { status: 404 });
}
