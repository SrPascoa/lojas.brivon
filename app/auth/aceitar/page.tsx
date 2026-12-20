'use client';

import { createBrowserClient } from '@supabase/ssr';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { AuthCard } from '@/components/auth-card';

// Destino do link de convite com o template padrão do Supabase: a sessão chega no
// fragmento do URL (#access_token=…), que só o browser consegue ler.
export default function AcceptInvitePage() {
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const accessToken = hash.get('access_token');
    const refreshToken = hash.get('refresh_token');
    if (!accessToken || !refreshToken) {
      setError(hash.get('error_description') ?? 'O link é inválido ou já foi usado.');
      return;
    }
    const supabase = createBrowserClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    );
    supabase.auth
      .setSession({ access_token: accessToken, refresh_token: refreshToken })
      .then(({ error: e }) => {
        if (e) setError('Não foi possível validar o convite. Peça um novo.');
        else window.location.replace('/nova-palavra-passe'); // limpa os tokens do URL
      });
  }, []);

  return (
    <AuthCard title={error ? 'Link inválido' : 'A validar o convite…'}>
      {error ? (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-muted">{error} Os links expiram ao fim de 24 horas.</p>
          <Link href="/recuperar-palavra-passe" className="text-sm font-semibold text-cobalt hover:underline">
            Pedir um novo link por e-mail
          </Link>
        </div>
      ) : (
        <p className="text-sm text-muted">Um momento.</p>
      )}
    </AuthCard>
  );
}
