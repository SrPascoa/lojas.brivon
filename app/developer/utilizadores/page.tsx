import Link from 'next/link';
import { Badge, EmptyState, PageHeader, SearchBox, table, Tabs } from '@/components/painel/ui';
import { ROLE_LABELS } from '@/lib/auth';
import { requireConsole } from '@/lib/console';
import { formatDate, timeAgo } from '@/lib/painel';
import { MigrationNotice } from '../ui';

type User = {
  user_id: string; email: string; created_at: string; last_sign_in_at: string | null; confirmed: boolean; platform_admin: boolean;
  stores: { id: string; name: string; role: string }[];
};

const VIEWS: { id: string; label: string; test: (u: User) => boolean }[] = [
  { id: 'todos', label: 'Todos', test: () => true },
  { id: 'owners', label: 'Owners', test: (u) => u.stores.some((s) => s.role === 'owner') },
  { id: 'por-entrar', label: 'Nunca entraram', test: (u) => !u.last_sign_in_at },
  { id: 'brivon', label: 'Equipa Brivon', test: (u) => u.platform_admin },
];

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ q?: string; ver?: string }> }) {
  const { q = '', ver } = await searchParams;
  const { db } = await requireConsole();
  const { data, error } = await db.rpc('platform_users');
  const users = (data ?? []) as User[];
  const view = VIEWS.find((v) => v.id === ver) ?? VIEWS[0];
  const needle = q.trim().toLowerCase();
  const list = users.filter(view.test).filter((u) => !needle
    || u.email.toLowerCase().includes(needle) || u.stores.some((s) => s.name.toLowerCase().includes(needle)));

  return (
    <>
      <PageHeader title="Utilizadores" subtitle="Equipas das empresas e da Brivon. Os clientes finais das lojas não aparecem aqui." />
      {error ? <MigrationNotice what="A lista ainda não está disponível." /> : (
        <>
          <Tabs items={VIEWS.map((v) => ({
            href: `/developer/utilizadores?ver=${v.id}${q ? `&q=${encodeURIComponent(q)}` : ''}`,
            label: `${v.label} (${users.filter(v.test).length})`, active: v === view,
          }))} />
          <SearchBox action="/developer/utilizadores" defaultValue={q} placeholder="E-mail ou empresa" hidden={{ ver: view.id }} />
          {list.length === 0 ? <EmptyState title="Nenhum utilizador encontrado" /> : (
            <div className="overflow-hidden rounded-2xl border border-line bg-surface">
              <div className={table.wrap}>
                <table className={table.table}>
                  <thead><tr>
                    <th className={table.th}>Utilizador</th><th className={table.th}>Empresas</th><th className={table.th}>Último acesso</th><th className={table.th}>Conta criada</th>
                  </tr></thead>
                  <tbody>
                    {list.map((u) => (
                      <tr key={u.user_id} className={table.row}>
                        <td data-cell="main" className={table.td}>
                          <span className="font-medium break-all">{u.email}</span>{' '}
                          {u.platform_admin && <Badge tone="bg-sky-50 text-sky-700">Brivon</Badge>}{' '}
                          {!u.confirmed && <Badge tone="bg-amber-soft text-amber">E-mail por confirmar</Badge>}
                        </td>
                        <td data-label="Empresas" className={table.td}>
                          <span>
                            {u.stores.slice(0, 4).map((s) => (
                              <span key={s.id} className="block">
                                <Link href={`/developer/empresas/${s.id}`} className="hover:underline">{s.name}</Link>{' '}
                                <span className="text-xs text-muted">{ROLE_LABELS[s.role] ?? s.role}</span>
                              </span>
                            ))}
                            {u.stores.length > 4 && <span className="text-xs text-muted">e mais {u.stores.length - 4}</span>}
                            {u.stores.length === 0 && '—'}
                          </span>
                        </td>
                        <td data-label="Último acesso" className={table.td}>{u.last_sign_in_at ? timeAgo(u.last_sign_in_at) : <span className="text-muted">nunca entrou</span>}</td>
                        <td data-label="Conta criada" className={`${table.td} whitespace-nowrap`}>{formatDate(u.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          <p className="mt-3 text-xs text-muted">Convites e links para nova palavra-passe: na ficha da empresa, em Equipa.</p>
        </>
      )}
    </>
  );
}
