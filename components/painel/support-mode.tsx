'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

// Faixa do modo suporte da Brivon + bloqueio de formulários de alteração no browser.
// A proteção real está na base de dados (só leitura) e no servidor (server actions recusadas);
// isto evita apenas cliques inúteis e explica porquê.
export function SupportMode({
  storeId, reason, expiresAt, endAction,
}: {
  storeId: string;
  reason: string;
  expiresAt: string;
  endAction: () => Promise<void>;
}) {
  const [blocked, setBlocked] = useState(false);

  useEffect(() => {
    const onSubmit = (e: SubmitEvent) => {
      const form = e.target as HTMLFormElement;
      if (form.closest('[data-support-allowed]')) return;
      // Pesquisas e filtros (GET para um URL) continuam a funcionar; tudo o resto é escrita.
      const action = form.getAttribute('action') ?? '';
      const method = (e.submitter?.getAttribute('formmethod') || form.getAttribute('method') || 'get').toLowerCase();
      const isNavigation = action !== '' && !action.startsWith('javascript:') && method === 'get' && !e.submitter?.hasAttribute('formaction');
      if (isNavigation) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      setBlocked(true);
    };
    document.addEventListener('submit', onSubmit, true);
    return () => document.removeEventListener('submit', onSubmit, true);
  }, []);

  useEffect(() => {
    if (!blocked) return;
    const t = setTimeout(() => setBlocked(false), 4000);
    return () => clearTimeout(t);
  }, [blocked]);

  const until = new Intl.DateTimeFormat('pt-PT', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Lisbon' }).format(new Date(expiresAt));

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-card border border-amber-300 bg-amber-soft px-4 py-3 text-sm">
        <div className="min-w-0 max-sm:w-full">
          <p className="font-semibold text-amber">Modo suporte Brivon · só leitura · até às {until}</p>
          <p className="text-xs text-muted sm:truncate">Motivo: {reason} · O owner da loja vê este acesso nas Definições.</p>
        </div>
        <div className="flex items-center gap-2" data-support-allowed>
          <Link href={`/developer/empresas/${storeId}`} className="rounded-lg px-3 py-3 text-xs font-semibold hover:bg-white/60 md:py-1.5">
            Ficha da empresa
          </Link>
          <form action={endAction}>
            <button type="submit" className="rounded-lg bg-ink px-3 py-3 text-xs md:py-1.5 font-semibold text-white hover:bg-slate-700">
              Terminar sessão
            </button>
          </form>
        </div>
      </div>
      {blocked && (
        <div role="alert" className="bottom-float fixed inset-x-0 z-50 mx-auto w-fit max-w-[90vw] rounded-xl bg-ink px-4 py-3 text-sm font-medium text-white shadow-lg">
          Modo suporte: só leitura. Peça à empresa para fazer a alteração.
        </div>
      )}
    </>
  );
}
