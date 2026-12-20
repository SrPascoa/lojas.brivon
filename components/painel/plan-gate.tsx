'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

// Loja sem plano pago: todas as páginas do painel mostram a escolha de plano, exceto a própria página do plano.
// (O layout não volta a ser desenhado ao navegar, por isso a decisão pela página atual é feita aqui.)
export function PlanGate({ planHref, locked, lockedView, banner, children }: {
  planHref: string;
  locked: boolean;
  lockedView: React.ReactNode;
  banner: { tone: string; text: string; link: boolean } | null;
  children: React.ReactNode;
}) {
  const onPlanPage = usePathname() === planHref;
  if (locked && !onPlanPage) return lockedView;
  return (
    <>
      {banner && !onPlanPage && (
        <div className={`mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm ${banner.tone}`}>
          <p>{banner.text}</p>
          {banner.link && <Link href={planHref} className="py-3 font-semibold underline md:py-0">Ver planos</Link>}
        </div>
      )}
      {children}
    </>
  );
}
