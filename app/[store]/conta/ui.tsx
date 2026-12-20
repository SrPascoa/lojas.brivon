import { Check } from 'lucide-react';
import Image from 'next/image';
import { assetUrl } from '@/lib/supabase';
import { cn } from '@/lib/utils';

// Peças visuais da área de cliente.

export const STATUS: Record<string, { label: string; tone: string }> = {
  pending: { label: 'A aguardar pagamento', tone: 'bg-amber-soft text-amber' },
  paid: { label: 'Pagamento confirmado', tone: 'bg-sky-50 text-sky-700' },
  processing: { label: 'Em preparação', tone: 'bg-violet-50 text-violet-700' },
  shipped: { label: 'Enviada', tone: 'bg-blue-50 text-blue-700' },
  delivered: { label: 'Entregue', tone: 'bg-emerald-soft text-emerald' },
  cancelled: { label: 'Cancelada', tone: 'bg-elevated text-muted' },
  refunded: { label: 'Reembolsada', tone: 'bg-red-50 text-red-700' },
};

export const IN_PROGRESS = ['pending', 'paid', 'processing', 'shipped'];

export const PAYMENT_LABELS: Record<string, string> = {
  card: 'Cartão', apple_pay: 'Apple Pay', google_pay: 'Google Pay', mbway: 'MB WAY', multibanco: 'Multibanco',
};

export const date = new Intl.DateTimeFormat('pt-PT', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Lisbon' });
export const dateTime = new Intl.DateTimeFormat('pt-PT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Lisbon' });
export const orderNumber = (n: number) => `#${String(n).padStart(5, '0')}`;

export function StatusBadge({ status }: { status: string }) {
  const s = STATUS[status] ?? { label: status, tone: 'bg-elevated text-muted' };
  return <span className={cn('inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold', s.tone)}>{s.label}</span>;
}

const STEPS = [
  { status: 'pending', label: 'Encomendada' },
  { status: 'paid', label: 'Paga' },
  { status: 'processing', label: 'Em preparação' },
  { status: 'shipped', label: 'Enviada' },
  { status: 'delivered', label: 'Entregue' },
];

/** Barra de progresso da encomenda (Encomendada → Entregue), com a data de cada passo quando existe. */
export function OrderProgress({ status, history = [], compact }: {
  status: string; history?: { status: string; at: string }[]; compact?: boolean;
}) {
  if (status === 'cancelled' || status === 'refunded') return null;
  const current = STEPS.findIndex((s) => s.status === status);
  const when = (s: string) => history.filter((h) => h.status === s).at(-1)?.at;
  return (
    <ol className="grid grid-cols-5" aria-label="Progresso da encomenda">
      {STEPS.map((step, i) => {
        const done = i <= current;
        const at = when(step.status);
        return (
          <li key={step.status} className="relative flex flex-col items-center text-center" aria-current={i === current ? 'step' : undefined}>
            {i > 0 && <span className={cn('absolute top-3 right-1/2 h-0.5 w-full', i <= current ? 'bg-emerald' : 'bg-line')} aria-hidden />}
            <span className={cn('relative z-10 flex size-6 items-center justify-center rounded-full border-2 text-white',
              done ? 'border-emerald bg-emerald' : 'border-line-strong bg-surface')}>
              {done && <Check className="size-3.5" strokeWidth={3} aria-hidden />}
            </span>
            {/* Em telemóvel só cabe o nome do passo atual; os outros continuam a ser lidos em voz alta. */}
            <span className={cn('mt-2 text-xs font-semibold max-sm:whitespace-nowrap', done ? 'text-ink' : 'text-muted', i !== current && 'max-sm:sr-only')}>{step.label}</span>
            {!compact && at && <span className="hidden text-[11px] text-muted sm:block">{date.format(new Date(at))}</span>}
          </li>
        );
      })}
    </ol>
  );
}

export function Thumbs({ images, size = 56 }: { images: (string | null)[]; size?: number }) {
  const list = images.filter(Boolean).slice(0, 4) as string[];
  if (!list.length) return null;
  return (
    <div className="flex -space-x-3">
      {list.map((img, i) => (
        <span key={i} className="overflow-hidden rounded-lg border-2 border-surface bg-elevated" style={{ width: size, height: size }}>
          <Image src={assetUrl(img)!} alt="" width={size} height={size} className="size-full object-cover" />
        </span>
      ))}
    </div>
  );
}

export function Panel({ title, action, children, className }: { title?: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn('rounded-card border border-line bg-surface p-4 sm:p-6', className)}>
      {(title || action) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="text-lg font-semibold">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function PageTitle({ title, text, action }: { title: string; text?: string; action?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold sm:text-3xl">{title}</h1>
        {text && <p className="mt-1 text-sm text-muted">{text}</p>}
      </div>
      {action}
    </div>
  );
}

export type MyOrder = {
  id: string; number: number; status: string; placed_at: string; total_cents: number; access_token: string;
  item_count: number; item_names: string | null; images: string[];
  payment: { method: string; status: string } | null;
  shipment: { carrier: string; tracking_number: string | null; tracking_url: string | null } | null;
};
