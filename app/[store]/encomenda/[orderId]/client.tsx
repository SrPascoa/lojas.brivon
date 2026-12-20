'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { retryPayment } from '../../actions';

// Atualiza a página periodicamente enquanto se espera pela confirmação do pagamento.
export function AutoRefresh({ seconds }: { seconds: number }) {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => router.refresh(), seconds * 1000);
    const stop = setTimeout(() => clearInterval(id), 6 * 60 * 1000); // MB WAY expira em 4 minutos
    return () => { clearInterval(id); clearTimeout(stop); };
  }, [router, seconds]);
  return null;
}

export function RetryPayment({ slug, orderId, token, methods }: {
  slug: string; orderId: string; token: string; methods: { method: string; label: string }[];
}) {
  const [method, setMethod] = useState(methods[0]?.method);
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        start(async () => {
          const r = await retryPayment(slug, orderId, token, method, phone);
          if (r.ok) window.location.assign(r.redirect); else setError(r.error);
        });
      }}
      className="space-y-3"
    >
      <div className="flex flex-wrap gap-2">
        {methods.map((m) => (
          <label key={m.method} className={`cursor-pointer rounded-lg border px-4 py-3 text-sm sm:py-2 font-semibold ${method === m.method ? 'border-ink bg-ink text-white' : 'border-line-strong'}`}>
            <input type="radio" className="sr-only" checked={method === m.method} onChange={() => setMethod(m.method)} />{m.label}
          </label>
        ))}
      </div>
      {method === 'mbway' && (
        <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Telemóvel MB WAY" inputMode="tel" aria-label="Telemóvel MB WAY"
          className="h-11 w-full rounded-lg sm:max-w-xs border border-line-strong bg-canvas px-3" />
      )}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <button disabled={pending} className="h-11 rounded-lg max-sm:w-full bg-ink px-5 text-sm font-semibold text-white disabled:opacity-60">
        {pending ? 'A processar…' : 'Pagar agora'}
      </button>
    </form>
  );
}
