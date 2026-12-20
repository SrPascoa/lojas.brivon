import { isSupabaseConfigured } from '@/lib/supabase';
import { adminClient } from '@/lib/supabase-server';

// Sonda de disponibilidade (UptimeRobot, BetterStack, Netlify health check): GET /api/health.
export async function GET() {
  const started = Date.now();
  if (!isSupabaseConfigured) {
    return Response.json(
      { status: 'ok', mode: 'demo', db: 'unconfigured', latency_ms: 0, timestamp: new Date().toISOString() },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  }

  try {
    const { error } = await adminClient().from('platform_plans').select('code', { head: true, count: 'exact' });
    const latency_ms = Date.now() - started;
    if (error) {
      return Response.json(
        { status: 'degraded', db: 'error', latency_ms, timestamp: new Date().toISOString() },
        { status: 503, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    return Response.json(
      { status: 'ok', db: 'ok', latency_ms, sentry: Boolean(process.env.SENTRY_DSN), timestamp: new Date().toISOString() },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch {
    return Response.json(
      { status: 'degraded', db: 'unreachable', latency_ms: Date.now() - started, timestamp: new Date().toISOString() },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
