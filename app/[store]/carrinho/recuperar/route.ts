import { NextResponse, type NextRequest } from 'next/server';
import { UUID_RE } from '@/lib/painel';
import { serverClient } from '@/lib/supabase-server';
import { STORE_BASE_HEADER } from '@/lib/tenant';

// Link "Voltar ao cesto" dos lembretes: junta os artigos ao cesto desta sessão (pode ser outro
// dispositivo) e abre o cesto. Um link inválido abre só o cesto.
export async function GET(request: NextRequest, { params }: { params: Promise<{ store: string }> }) {
  const { store } = await params;
  const base = request.headers.get(STORE_BASE_HEADER) ?? `/${store}`;
  const c = request.nextUrl.searchParams.get('c') ?? '';
  const t = request.nextUrl.searchParams.get('t') ?? '';
  if (UUID_RE.test(c) && UUID_RE.test(t)) {
    const db = await serverClient();
    const { data } = await db.auth.getUser();
    if (!data.user) await db.auth.signInAnonymously();
    await db.rpc('cart_recover', { p_cart_id: c, p_token: t });
  }
  return NextResponse.redirect(new URL(`${base}/carrinho`, request.url));
}
