import { Badge, Card, PageHeader } from '@/components/painel/ui';
import { platformHost, siteUrl } from '@/lib/auth';
import { billingConfigured } from '@/lib/billing';
import { requireConsole } from '@/lib/console';
import { bankDetails } from '@/lib/transfers';
import { Kpi } from '../ui';

// Diz se cada ligação está configurada neste ambiente. Nunca mostra o valor das chaves.
type Check = { name: string; ok: boolean; vars: string; missing: string; optional?: boolean };

const has = (...names: string[]) => names.every((n) => Boolean(process.env[n]));

export default async function SystemPage() {
  const { db } = await requireConsole();
  const started = performance.now();
  const { error } = await db.from('platform_plans').select('code').limit(1);
  const latency = Math.round(performance.now() - started);

  const checks: Check[] = [
    { name: 'Cobrança Stripe dos planos', ok: billingConfigured(), vars: 'BRIVON_STRIPE_SECRET_KEY', missing: 'As empresas não conseguem subscrever por cartão nem débito direto.' },
    { name: 'Webhook Stripe dos planos', ok: has('BRIVON_STRIPE_WEBHOOK_SECRET'), vars: 'BRIVON_STRIPE_WEBHOOK_SECRET', missing: 'Pagamentos e cancelamentos na Stripe não chegam à plataforma.' },
    { name: 'Transferência bancária', ok: Boolean(bankDetails()), vars: 'BRIVON_IBAN', missing: 'Sem um IBAN válido, as empresas não veem esta opção.' },
    { name: 'E-mails da plataforma', ok: has('RESEND_API_KEY', 'RESEND_FROM'), vars: 'RESEND_API_KEY, RESEND_FROM', missing: 'Não saem e-mails de registo, de planos nem de encomendas das lojas sem Resend próprio.' },
    { name: 'Tarefas agendadas', ok: has('CRON_SECRET'), vars: 'CRON_SECRET', missing: 'Não há lembretes de carrinho, avisos de stock, seguimento CTT nem avisos de renovação.' },
    { name: 'Contas e convites', ok: has('SUPABASE_SERVICE_ROLE_KEY'), vars: 'SUPABASE_SERVICE_ROLE_KEY', missing: 'Não se criam lojas nem convites.' },
    { name: 'Convites por e-mail', ok: process.env.AUTH_SMTP === 'true', vars: 'AUTH_SMTP', missing: 'Os convites mostram um link para copiar e enviar à pessoa.', optional: true },
    { name: 'Sentry', ok: has('SENTRY_DSN'), vars: 'SENTRY_DSN', missing: 'Os erros ficam só nesta consola.', optional: true },
  ];
  const failing = checks.filter((c) => !c.ok && !c.optional).length;
  const production = process.env.NODE_ENV === 'production';

  return (
    <>
      <PageHeader title="Estado do sistema" subtitle={`${platformHost()} · ${siteUrl()}`} />
      <div className="mb-5 grid gap-3 sm:grid-cols-3 sm:gap-4">
        <Kpi label="Base de dados" value={error ? 'Com erro' : 'A funcionar'} hint={error ? error.message : `respondeu em ${latency} ms`} />
        <Kpi label="Ligações" value={failing === 0 ? 'Completas' : `${failing} em falta`} hint="das obrigatórias para a operação" />
        <Kpi label="Ambiente" value={production ? 'Produção' : 'Desenvolvimento'}
          hint={process.env.PAYMENTS_SANDBOX === 'true' && !production ? 'pagamentos simulados ligados' : 'pagamentos reais'} />
      </div>
      <Card title="Configuração deste ambiente">
        <ul className="-mt-3 divide-y divide-elevated text-sm">
          {checks.map((c) => (
            <li key={c.name} className="flex items-start justify-between gap-4 py-3">
              <div className="min-w-0">
                <p className="font-medium">{c.name} {c.optional && <span className="font-normal text-muted">(opcional)</span>}</p>
                {!c.ok && <p className="text-muted">{c.missing}</p>}
                <p className="font-mono text-xs break-all text-muted">{c.vars}</p>
              </div>
              <Badge tone={c.ok ? 'bg-emerald-soft text-emerald' : c.optional ? undefined : 'bg-amber-soft text-amber'}>{c.ok ? 'Configurado' : 'Em falta'}</Badge>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted">
          As variáveis definem-se no Netlify e em .env.local. Para vigiar a disponibilidade a partir de fora, use{' '}
          <a href="/api/health" target="_blank" rel="noopener" className="font-semibold text-brivon-blue hover:underline">/api/health</a>.
        </p>
      </Card>
    </>
  );
}
