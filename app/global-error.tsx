'use client';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="pt-PT">
      <body style={{ fontFamily: 'system-ui, sans-serif', margin: 0, padding: '48px 16px', textAlign: 'center', color: '#0f172a' }}>
        <div style={{ maxWidth: 460, margin: '80px auto' }}>
          <h1 style={{ fontSize: 24, marginBottom: 8 }}>Serviço temporariamente indisponível</h1>
          <p style={{ color: '#64748b', fontSize: 15 }}>
            Ocorreu uma falha inesperada ao carregar a página. Por favor, tente novamente.
          </p>
          {error.digest && <p style={{ fontFamily: 'monospace', fontSize: 12, color: '#94a3b8' }}>Ref.: {error.digest}</p>}
          <button
            type="button"
            onClick={reset}
            style={{ marginTop: 20, background: '#0f172a', color: '#fff', border: 0, borderRadius: 8, padding: '10px 20px', fontWeight: 600, cursor: 'pointer' }}
          >
            Recarregar página
          </button>
        </div>
      </body>
    </html>
  );
}
