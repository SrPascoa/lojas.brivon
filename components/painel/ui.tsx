import Link from 'next/link';
import { cn } from '@/lib/utils';

// Peças visuais do dashboard (server components).

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-3 sm:mb-6">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold text-balance sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {/* Em telemóvel os botões repartem a largura do ecrã. */}
      {actions && <div className="flex flex-wrap gap-2 max-sm:w-full max-sm:*:grow">{actions}</div>}
    </div>
  );
}

export function Card({
  title, action, children, className, padded = true,
}: {
  title?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string; padded?: boolean;
}) {
  return (
    <section className={cn('min-w-0 rounded-2xl border border-line bg-surface shadow-[0_1px_2px_rgb(15_23_42/0.04)]', className)}>
      {(title || action) && (
        <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 pt-4 sm:px-5 sm:pt-5">
          {title && <h2 className="font-display text-base font-semibold">{title}</h2>}
          {action && <div className="max-md:[&>a]:-my-3 max-md:[&>a]:inline-block max-md:[&>a]:py-3">{action}</div>}
        </header>
      )}
      <div className={padded ? 'p-4 sm:p-5' : 'pt-3'}>{children}</div>
    </section>
  );
}

const BUTTON = {
  primary: 'bg-ink text-white hover:bg-slate-800',
  brand: 'bg-gradient-to-r from-brivon-orange to-brivon-blue text-white hover:brightness-110',
  secondary: 'border border-line-strong bg-surface text-ink hover:bg-elevated',
  ghost: 'text-ink hover:bg-elevated',
  danger: 'border border-red-200 bg-surface text-red-700 hover:bg-red-50',
};
export type ButtonVariant = keyof typeof BUTTON;
export const buttonClass = (variant: ButtonVariant = 'primary', size: 'sm' | 'md' = 'md') =>
  cn(
    'inline-flex items-center justify-center gap-1.5 rounded-lg font-semibold transition disabled:opacity-60',
    size === 'sm' ? 'h-10 px-3 text-xs md:h-8' : 'h-11 px-4 text-sm md:h-10',
    BUTTON[variant],
  );

export function LinkButton({
  href, children, variant = 'primary', size = 'md', className, target,
}: {
  href: string; children: React.ReactNode; variant?: ButtonVariant; size?: 'sm' | 'md'; className?: string; target?: string;
}) {
  return <Link href={href} target={target} className={cn(buttonClass(variant, size), className)}>{children}</Link>;
}

export function Badge({ children, tone = 'bg-elevated text-muted', className }: { children: React.ReactNode; tone?: string; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold', tone, className)}>
      {children}
    </span>
  );
}

export function EmptyState({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-line-strong px-6 py-10 text-center">
      <p className="font-semibold">{title}</p>
      {children && <div className="mt-2 text-sm text-muted">{children}</div>}
    </div>
  );
}

// Separadores por link (filtros por estado, períodos…).
export function Tabs({ items }: { items: { href: string; label: React.ReactNode; active: boolean }[] }) {
  return (
    <nav className="scroll-row mb-4 flex max-w-full gap-1 rounded-xl border border-line bg-surface p-1 max-sm:w-full" aria-label="Filtros">
      {items.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={t.active ? 'page' : undefined}
          className={cn(
            'grow whitespace-nowrap rounded-lg px-3 py-2.5 text-center text-sm font-semibold transition sm:grow-0 md:py-1.5',
            t.active ? 'bg-ink text-white' : 'text-muted hover:bg-elevated hover:text-ink',
          )}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

// Em telemóvel cada linha é um cartão (.table-cards em globals.css): as células levam data-label
// (nome da coluna) ou data-cell ("main" título, "side" à direita, "actions" botões).
export const table = {
  wrap: 'md:overflow-x-auto',
  table: 'table-cards w-full text-left text-sm md:min-w-[640px]',
  th: 'border-b border-line px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted',
  td: 'border-b border-elevated px-4 py-3 align-middle',
  row: 'transition hover:bg-canvas',
};

export function SearchBox({ action, defaultValue, placeholder, hidden }: {
  action: string; defaultValue?: string; placeholder: string; hidden?: Record<string, string>;
}) {
  return (
    <form action={action} className="mb-4 flex flex-1 items-center gap-2 rounded-lg border max-sm:basis-full sm:min-w-[220px] border-line-strong bg-surface px-3">
      {hidden && Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <svg aria-hidden viewBox="0 0 24 24" className="size-4 text-muted" fill="none" stroke="currentColor" strokeWidth={2}>
        <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
      </svg>
      <input name="q" defaultValue={defaultValue} placeholder={placeholder} aria-label={placeholder}
        type="search" enterKeyHint="search" className="h-11 w-full bg-transparent text-sm outline-none md:h-10" />
    </form>
  );
}

// Variação face ao período anterior (cor + seta + texto: nunca só cor).
export function Delta({ current, previous }: { current: number; previous: number }) {
  if (!previous) return <span className="text-xs text-muted">sem período anterior</span>;
  const pct = ((current - previous) / previous) * 100;
  const up = pct >= 0;
  return (
    <span className={cn('inline-flex items-center gap-1 text-xs font-semibold', up ? 'text-emerald' : 'text-red-700')}>
      <span aria-hidden>{up ? '↑' : '↓'}</span>
      {Math.abs(pct).toLocaleString('pt-PT', { maximumFractionDigits: 1 })}%
      <span className="font-normal text-muted">vs. <span className="max-sm:hidden">período </span>anterior</span>
    </span>
  );
}
