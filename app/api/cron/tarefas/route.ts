import { runAbandonedCarts, runStockAlerts } from '@/lib/cron';
import { reportError } from '@/lib/monitoring';
import { runCttTrackingSync } from '@/lib/shipping/ctt';
import { adminClient } from '@/lib/supabase-server';
import { runTransferTasks } from '@/lib/transfers';

// Tarefas periódicas: expira encomendas por pagar, envia lembretes de carrinho abandonado e
// avisos de stock. Chamada pela função agendada do Netlify (netlify/functions/tarefas.mts)
// a cada 15 minutos, com CRON_SECRET. Cada tarefa corre mesmo que outra falhe.
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) return new Response('Não autorizado', { status: 401 });

  const run = async <T,>(taskName: string, fn: () => Promise<T>) => {
    try {
      return await fn();
    } catch (err) {
      await reportError(err, { source: 'cron', route: `/api/cron/tarefas (${taskName})` });
      return err instanceof Error ? `erro: ${err.message}` : 'erro';
    }
  };
  const result = {
    expiradas: await run('expiradas', async () => {
      const { data, error } = await adminClient().rpc('expire_pending_orders');
      if (error) throw new Error(error.message);
      return data as number;
    }),
    carrinhos: await run('carrinhos', runAbandonedCarts),
    stock: await run('stock', runStockAlerts),
    ctt: await run('ctt', runCttTrackingSync),
    transferencias: await run('transferencias', runTransferTasks),
  };
  return Response.json(result);
}
