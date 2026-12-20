'use client';

import Link from 'next/link';
import { useEffect } from 'react';

export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[erro]', error);
  }, [error]);

  return (
    <main className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center px-4 text-center">
      <h1 className="font-display text-2xl font-bold">Ocorreu um erro inesperado</h1>
      <p className="mt-2 text-sm text-muted">
        A nossa equipa já foi notificada. Pode tentar novamente ou voltar à página inicial.
      </p>
      {error.digest && <p className="mt-2 font-mono text-xs text-muted">Referência: {error.digest}</p>}
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={reset}
          className="rounded-lg bg-ink px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90"
        >
          Tentar novamente
        </button>
        <Link href="/" className="rounded-lg border border-line-strong px-5 py-2.5 text-sm font-semibold hover:bg-elevated">
          Página inicial
        </Link>
      </div>
    </main>
  );
}
