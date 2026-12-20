import type { Metadata } from 'next';
import { ConsoleShell } from '@/components/developer/shell';
import { requireConsole } from '@/lib/console';
import { signOut } from '../entrar/actions';

export const metadata: Metadata = { title: 'Developer Console · Lojas Brivon', robots: { index: false } };
export const dynamic = 'force-dynamic';

export default async function DeveloperLayout({ children }: { children: React.ReactNode }) {
  const { user, db } = await requireConsole();
  const count = { count: 'exact', head: true } as const;
  const [transfers, errors, invoices] = await Promise.all([
    db.from('platform_transfers').select('id', count).eq('status', 'pending').not('proof_path', 'is', null).is('deleted_at', null),
    db.from('error_logs').select('id', count).is('resolved_at', null).is('deleted_at', null),
    db.from('platform_invoices').select('id', count).eq('status', 'issued').lt('due_at', new Date().toISOString()).is('deleted_at', null),
  ]);
  return (
    <ConsoleShell email={user.email ?? ''} signOut={signOut}
      badges={{ transfers: transfers.count ?? 0, errors: errors.count ?? 0, invoices: invoices.count ?? 0 }}>
      {children}
    </ConsoleShell>
  );
}
