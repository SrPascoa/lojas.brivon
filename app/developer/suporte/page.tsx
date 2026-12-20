import Link from 'next/link';
import { Badge, EmptyState, PageHeader, table } from '@/components/painel/ui';
import { requireConsole } from '@/lib/console';
import { formatDateTime } from '@/lib/painel';

type Session = {
  id: string; store_id: string; admin_user_id: string; reason: string; started_at: string; expires_at: string; ended_at: string | null;
  stores: { name: string } | null;
};

export default async function SupportPage() {
  const { db } = await requireConsole();
  const [{ data, error }, { data: users }] = await Promise.all([
    db.from('platform_support_sessions').select('id, store_id, admin_user_id, reason, started_at, expires_at, ended_at, stores (name)')
      .is('deleted_at', null).order('started_at', { ascending: false }).limit(200),
    db.rpc('platform_users'),
  ]);
  if (error) throw new Error(error.message);
  const list = data as unknown as Session[];
  const email = new Map(((users ?? []) as { user_id: string; email: string }[]).map((u) => [u.user_id, u.email]));
  return (
    <>
      <PageHeader title="Acessos de suporte" subtitle="Cada entrada da Brivon no painel de uma loja (só leitura, 60 minutos). Cada empresa vê os seus nas Definições." />
      {list.length === 0 ? <EmptyState title="Ainda não houve acessos">Para entrar numa loja, abra a ficha da empresa e indique o motivo.</EmptyState> : (
        <div className="overflow-hidden rounded-2xl border border-line bg-surface">
          <div className={table.wrap}>
            <table className={table.table}>
              <thead><tr>
                <th className={table.th}>Empresa</th><th className={table.th}>Motivo</th><th className={table.th}>Quem</th><th className={table.th}>Início</th><th className={table.th}>Fim</th>
              </tr></thead>
              <tbody>
                {list.map((s) => {
                  const active = !s.ended_at && new Date(s.expires_at) > new Date();
                  return (
                    <tr key={s.id} className={table.row}>
                      <td data-cell="main" className={table.td}><Link href={`/developer/empresas/${s.store_id}`} className="font-semibold hover:underline">{s.stores?.name ?? '—'}</Link></td>
                      <td data-label="Motivo" className={table.td}>{s.reason}</td>
                      <td data-label="Quem" className={table.td}>{email.get(s.admin_user_id) ?? '—'}</td>
                      <td data-label="Início" className={`${table.td} whitespace-nowrap`}>{formatDateTime(s.started_at)}</td>
                      <td data-label="Fim" className={`${table.td} whitespace-nowrap`}>{active ? <Badge tone="bg-amber-soft text-amber">Ativa</Badge> : formatDateTime(s.ended_at ?? s.expires_at)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
