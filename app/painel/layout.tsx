import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth';

export const metadata: Metadata = { title: 'Painel · Lojas Brivon', robots: { index: false } };

// Conteúdo por utilizador: nunca pré-renderizar nem guardar em cache.
export const dynamic = 'force-dynamic';

export default async function PanelRootLayout({ children }: { children: React.ReactNode }) {
  await requireUser();
  return children;
}
