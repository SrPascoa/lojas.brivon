import { PageHeader } from '@/components/painel/ui';
import { requirePermission } from '@/lib/painel';
import { PlanPanel } from './plan-panel';

export default async function PlanPage({ params, searchParams }: {
  params: Promise<{ storeId: string }>; searchParams: Promise<{ subscrito?: string; erro?: string }>;
}) {
  const { storeId } = await params;
  const { subscrito, erro } = await searchParams;
  await requirePermission(storeId, 'store');
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Plano e faturação" subtitle="O plano da sua loja na Brivon, a mensalidade e os pagamentos." />
      {subscrito && (
        <p role="status" className="mb-6 rounded-xl bg-emerald-soft p-4 text-sm text-emerald">
          Obrigado! A subscrição foi registada. Pode demorar alguns segundos até aparecer aqui.
        </p>
      )}
      {erro === 'portal' && (
        <p role="alert" className="mb-6 rounded-xl bg-red-50 p-4 text-sm text-red-700">Não foi possível abrir o portal de pagamento. Tente de novo.</p>
      )}
      <PlanPanel storeId={storeId} />
    </div>
  );
}
