// Instrumentação nativa do Next.js: captura automaticamente erros não tratados em Server Components,
// Server Actions e Route Handlers.

export async function onRequestError(
  err: { digest?: string } & Error,
  request: { path: string; method: string },
  context: { routePath: string; routeType: string },
) {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { reportError } = await import('@/lib/monitoring');
    await reportError(err, {
      source: request.path.startsWith('/api/webhooks') ? 'webhook'
        : request.path.startsWith('/api/cron') ? 'cron' : 'server',
      route: context.routePath || request.path,
      context: { method: request.method, routeType: context.routeType, digest: err.digest },
    });
  }
}
