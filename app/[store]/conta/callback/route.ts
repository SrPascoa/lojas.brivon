import type { EmailOtpType } from '@supabase/supabase-js';
import { NextResponse, type NextRequest } from 'next/server';
import { afterSignIn, anonymousId, safeStoreNext } from '@/lib/customer-auth';
import { getStoreBySlug } from '@/lib/stores';
import { isSupabaseConfigured } from '@/lib/supabase';
import { serverClient } from '@/lib/supabase-server';
import { STORE_BASE_HEADER } from '@/lib/tenant';

// Regresso do Google (?code=) e dos links por e-mail (?token_hash=&type=): cria a sessão,
// passa o cesto anónimo para a conta, liga a ficha de cliente e segue para "next".
export async function GET(request: NextRequest, { params }: { params: Promise<{ store: string }> }) {
  const store = await getStoreBySlug((await params).store);
  const base = request.headers.get(STORE_BASE_HEADER) ?? `/${store?.slug ?? ''}`;
  const q = request.nextUrl.searchParams;
  const fail = (reason: string) => NextResponse.redirect(new URL(`${base}/conta/entrar?erro=${reason}`, request.url));
  if (!store || !isSupabaseConfigured) return NextResponse.redirect(new URL(base || '/', request.url));
  if (q.get('error')) return fail('google');

  const db = await serverClient();
  const anon = await anonymousId(db); // o cesto de antes de entrar
  const tokenHash = q.get('token_hash');
  const type = q.get('type') as EmailOtpType | null;
  const code = q.get('code');
  const { error } = tokenHash && type
    ? await db.auth.verifyOtp({ type, token_hash: tokenHash })
    : code ? await db.auth.exchangeCodeForSession(code) : { error: new Error('link sem token') };
  if (error) return fail('link');

  await afterSignIn(db, store.id, anon);
  return NextResponse.redirect(new URL(safeStoreNext(q.get('next'), base), request.url));
}
