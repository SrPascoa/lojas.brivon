import { Badge } from '@/components/painel/ui';
import { STATE, type Company, type StoreState } from '@/lib/console';

// Peças pequenas partilhadas pelas páginas da consola (server components).

export function Kpi({ label, value, hint }: { label: string; value: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-2xl border border-line bg-surface p-4 shadow-[0_1px_2px_rgb(15_23_42/0.04)] sm:p-5">
      <p className="text-sm text-muted">{label}</p>
      <p className="tnum mt-1 font-display text-[clamp(1.125rem,5.4vw,1.625rem)] leading-tight font-bold">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export const StateBadge = ({ state }: { state: StoreState }) => <Badge tone={STATE[state].tone}>{STATE[state].label}</Badge>;

export const InternalBadge = ({ company }: { company: Pick<Company, 'internal'> }) =>
  company.internal ? <Badge tone="bg-violet-50 text-violet-700">Interna</Badge> : null;

/** As funções novas da base de dados ainda não existem: o resto da consola funciona na mesma. */
export function MigrationNotice({ what }: { what: string }) {
  return (
    <p role="status" className="mb-5 rounded-xl bg-amber-soft p-4 text-sm text-amber">
      {what} Falta aplicar a migração 20261218000028 na Supabase: <code className="font-mono text-xs">npx supabase db push --remote</code>
    </p>
  );
}
