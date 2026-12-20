import { adminClient } from '@/lib/supabase-server';

// Liberta stock de encomendas não pagas. O pg_cron do Supabase já o faz a cada 5 minutos;
// este endpoint é uma alternativa (ex.: Netlify Scheduled Functions), protegido por CRON_SECRET.
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) return new Response('Não autorizado', { status: 401 });
  const { data, error } = await adminClient().rpc('expire_pending_orders');
  if (error) return new Response(error.message, { status: 500 });
  return Response.json({ expiradas: data });
}
