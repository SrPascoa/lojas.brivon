import { Card, LinkButton, PageHeader } from '@/components/painel/ui';
import { platformHost } from '@/lib/auth';
import { requireConsole } from '@/lib/console';
import { formatPrice } from '@/lib/format';
import { listPlans } from '@/lib/plans';
import { CreateStoreForm } from '../../forms';

export default async function NewCompanyPage() {
  await requireConsole();
  const plans = (await listPlans()).map((p) => ({ value: p.code, label: `${p.name} (${formatPrice(p.monthly_cents)}/mês)` }));
  return (
    <>
      <PageHeader title="Nova empresa" subtitle="Cria a loja e convida o CEO. As empresas também se registam sozinhas em /planos."
        actions={<LinkButton href="/developer/empresas" variant="secondary">Voltar às empresas</LinkButton>} />
      <Card><CreateStoreForm host={platformHost()} plans={plans} /></Card>
    </>
  );
}
