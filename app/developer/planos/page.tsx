import { Card, LinkButton, PageHeader } from '@/components/painel/ui';
import { listCompanies } from '@/lib/console';
import { centsToInput } from '@/lib/painel';
import { FEATURES, type Feature } from '@/lib/plans';
import { MigrationNotice } from '../ui';
import { PlanForm } from './forms';

export default async function PlansPage() {
  const { companies, plans, statsReady } = await listCompanies();
  const features = (Object.keys(FEATURES) as Feature[]).map((id) => ({ id, ...FEATURES[id] }));
  return (
    <>
      <PageHeader title="Planos e preços" subtitle="O que as empresas veem em /planos e o que cada plano permite."
        actions={<LinkButton href="/planos" target="_blank" variant="secondary">Ver página pública</LinkButton>} />
      {!statsReady && <MigrationNotice what="Ainda não é possível guardar alterações aos planos." />}
      <div className="mb-5 rounded-xl bg-sky-50 p-4 text-sm text-sky-900">
        <p><strong>Preço:</strong> o novo valor aplica-se a subscrições e pedidos novos e às faturas manuais seguintes. Quem já paga pela Stripe mantém o preço com que subscreveu.</p>
        <p className="mt-1"><strong>Limites e funcionalidades:</strong> mudam já para todas as empresas do plano. Retirar uma funcionalidade desliga-a também a quem já a usa.</p>
      </div>
      <div className="space-y-5">
        {plans.map((p) => {
          const n = companies.filter((c) => c.plan_code === p.code).length;
          return (
            <Card key={p.code} title={p.name} action={<span className="text-xs text-muted">{n} {n === 1 ? 'loja' : 'lojas'} neste plano, incluindo internas</span>}>
              <PlanForm plan={p} monthly={centsToInput(p.monthly_cents)} features={features} />
            </Card>
          );
        })}
      </div>
    </>
  );
}
