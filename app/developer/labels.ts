// Etiquetas partilhadas pelas páginas da Developer Console.
export const STATUS: Record<string, { label: string; tone: string }> = {
  draft: { label: 'Rascunho', tone: 'bg-elevated text-muted' },
  active: { label: 'Publicada', tone: 'bg-emerald-soft text-emerald' },
  suspended: { label: 'Suspensa', tone: 'bg-amber-soft text-amber' },
};

export const PROVIDER_LABELS: Record<string, string> = {
  stripe: 'Stripe', ifthenpay: 'ifthenpay (MB WAY / Multibanco)', easypay: 'easypay', moloni: 'Moloni',
  invoicexpress: 'InvoiceXpress', ctt: 'CTT', dpd: 'DPD', gls: 'GLS', resend: 'Resend (e-mail)',
};
