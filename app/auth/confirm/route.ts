import type { EmailOtpType } from '@supabase/supabase-js';
import { NextResponse, type NextRequest } from 'next/server';
import { safeNext } from '@/lib/auth';
import { isSupabaseConfigured } from '@/lib/supabase';
import { serverClient } from '@/lib/supabase-server';

// Links dos e-mails de convite e recuperação. Cria a sessão e segue para "next".
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const tokenHash = params.get('token_hash');
  const type = params.get('type') as EmailOtpType | null;
  const code = params.get('code');
  const next = safeNext(params.get('next'));
  if (!isSupabaseConfigured) return NextResponse.redirect(new URL('/entrar', request.url));

  const db = await serverClient();
  const { error } = tokenHash && type
    ? await db.auth.verifyOtp({ type, token_hash: tokenHash })
    : code
      ? await db.auth.exchangeCodeForSession(code)
      : { error: new Error('link sem token') };

  return NextResponse.redirect(new URL(error ? '/entrar?erro=link' : next, request.url));
}
