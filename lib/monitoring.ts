import 'server-only';
import { randomUUID } from 'node:crypto';
import { isSupabaseConfigured } from './supabase';
import { adminClient } from './supabase-server';

// Monitorização centralizada de erros: guarda em public.error_logs (visível em /developer/erros)
// e, se SENTRY_DSN estiver definido, reencaminha o evento pela Envelope API do Sentry (sem SDK pesado).

export type ErrorSource = 'server' | 'client' | 'cron' | 'webhook';

function parseSentryDsn(dsn: string): { endpoint: string; key: string } | null {
  try {
    const u = new URL(dsn);
    const key = u.username;
    const projectId = u.pathname.replace(/^\/+/, '').split('/')[0];
    if (!key || !projectId) return null;
    return { endpoint: `${u.protocol}//${u.host}/api/${projectId}/envelope/`, key };
  } catch {
    return null;
  }
}

async function sendToSentry(message: string, stack: string | undefined, info: {
  level: 'warn' | 'error' | 'fatal'; source: ErrorSource; route?: string; context?: Record<string, unknown>;
}) {
  const dsn = process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN;
  if (!dsn) return;
  const parsed = parseSentryDsn(dsn);
  if (!parsed) return;

  const eventId = randomUUID().replace(/-/g, '');
  const header = JSON.stringify({ event_id: eventId, sent_at: new Date().toISOString(), dsn });
  const itemHeader = JSON.stringify({ type: 'event' });
  const payload = JSON.stringify({
    event_id: eventId,
    timestamp: Date.now() / 1000,
    platform: 'node',
    level: info.level === 'warn' ? 'warning' : info.level,
    environment: process.env.NODE_ENV ?? 'production',
    transaction: info.route,
    tags: { source: info.source, ...(info.route ? { route: info.route } : {}) },
    extra: info.context ?? {},
    message: { formatted: message },
    ...(stack ? { extra_stack: stack.slice(0, 4000) } : {}),
  });

  await fetch(parsed.endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-sentry-envelope',
      'X-Sentry-Auth': `Sentry sentry_version=7, sentry_client=brivon/1.0, sentry_key=${parsed.key}`,
    },
    body: `${header}\n${itemHeader}\n${payload}`,
    cache: 'no-store',
  }).catch(() => {});
}

export async function reportError(
  err: unknown,
  info: { level?: 'warn' | 'error' | 'fatal'; source: ErrorSource; route?: string; context?: Record<string, unknown> },
): Promise<void> {
  const level = info.level ?? 'error';
  const message = (err instanceof Error ? err.message : String(err ?? 'Erro desconhecido')).slice(0, 2000);
  const stack = err instanceof Error ? err.stack?.slice(0, 8000) : undefined;
  console.error(`[monitor:${info.source}]${info.route ? ` ${info.route}` : ''}:`, message);

  try {
    await Promise.all([
      isSupabaseConfigured
        ? adminClient().from('error_logs').insert({
            level, source: info.source, route: info.route ?? null,
            message, stack: stack ?? null, context: info.context ?? {},
          })
        : Promise.resolve(),
      sendToSentry(message, stack, { level, source: info.source, route: info.route, context: info.context }),
    ]);
  } catch {
    // Nunca propagar falhas do próprio sistema de monitorização.
  }
}
