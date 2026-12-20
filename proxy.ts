import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { isPlatformHost, STORE_BASE_HEADER } from '@/lib/tenant';

// Caminhos que usam sessão (login de empresas e plataforma).
const SESSION_PATHS = ['/painel', '/developer', '/entrar', '/nova-palavra-passe'];

// Renova o token de sessão (cookies) e devolve o utilizador. Padrão @supabase/ssr.
async function withSession(request: NextRequest, requestHeaders: Headers) {
  let response = NextResponse.next({ request: { headers: requestHeaders } });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return { response, user: null };

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        requestHeaders.set('cookie', request.cookies.toString());
        response = NextResponse.next({ request: { headers: requestHeaders } });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  const { data } = await supabase.auth.getUser();
  return { response, user: data.user };
}

// Domínio próprio → slug da loja. Cache curta por instância para não consultar a BD a cada pedido.
const TTL_MS = 60_000;
const domainCache = new Map<string, { slug: string | null; expires: number }>();

async function slugForDomain(hostname: string): Promise<string | null> {
  const hit = domainCache.get(hostname);
  if (hit && hit.expires > Date.now()) return hit.slug;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;

  // O RLS só devolve domínios verificados de lojas ativas.
  const res = await fetch(
    `${url}/rest/v1/store_domains?select=stores(slug)&hostname=eq.${encodeURIComponent(hostname)}&limit=1`,
    { headers: { apikey: key, Authorization: `Bearer ${key}` } },
  );
  const rows: { stores: { slug: string } | null }[] = res.ok ? await res.json() : [];
  const slug = rows[0]?.stores?.slug ?? null;
  domainCache.set(hostname, { slug, expires: Date.now() + TTL_MS });
  return slug;
}

export async function proxy(request: NextRequest) {
  const host = request.headers.get('host') ?? '';
  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete(STORE_BASE_HEADER); // nunca confiar no valor vindo do browser

  // loja.brivon.pt/<slug>, localhost e *.netlify.app: encaminhamento normal por caminho.
  if (isPlatformHost(host)) {
    const { pathname, search } = request.nextUrl;
    // Renova a sessão nas páginas de login/painel e, na loja, só quando já existe sessão (cesto).
    const hasSession = request.cookies.getAll().some((c) => c.name.startsWith('sb-') && c.name.includes('auth-token'));
    if (!SESSION_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`)) && !(hasSession && !pathname.startsWith('/api/'))) {
      return NextResponse.next({ request: { headers: requestHeaders } });
    }
    const { response, user } = await withSession(request, requestHeaders);
    if (!user && /^\/(painel|developer)(\/|$)/.test(pathname) && process.env.NEXT_PUBLIC_SUPABASE_URL) {
      const login = new URL('/entrar', request.url);
      login.searchParams.set('next', pathname + search);
      return NextResponse.redirect(login);
    }
    return response;
  }

  const slug = await slugForDomain(host.toLowerCase().split(':')[0]);
  if (!slug) {
    return new NextResponse('Loja não encontrada', { status: 404 });
  }

  // atelieratlantico.pt/produto/x → /AtelierAtlantico/produto/x (o URL no browser não muda)
  const url = request.nextUrl.clone();
  url.pathname = `/${slug}${url.pathname === '/' ? '' : url.pathname}`;
  requestHeaders.set(STORE_BASE_HEADER, '');
  return NextResponse.rewrite(url, { request: { headers: requestHeaders } });
}

export const config = {
  // Ignora ficheiros estáticos e imagens otimizadas.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|webp|avif|ico|txt|xml)$).*)'],
};
