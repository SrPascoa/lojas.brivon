// Resolução de loja: por caminho (loja.brivon.pt/<slug>) ou por domínio próprio verificado.

export const STORE_SLUG_RE = /^[A-Za-z0-9][A-Za-z0-9-]{1,61}[A-Za-z0-9]$/;

// Cabeçalho que o proxy envia às páginas com o prefixo dos links da loja:
// "/AgroPascoa" na plataforma, "" num domínio próprio.
export const STORE_BASE_HEADER = 'x-store-base';

const configured = (process.env.PLATFORM_HOSTS ?? '')
  .split(',')
  .map((h) => h.trim().toLowerCase())
  .filter(Boolean);

export function isPlatformHost(host: string): boolean {
  const h = host.toLowerCase().split(':')[0];
  return h === 'localhost' || h === '127.0.0.1' || h.endsWith('.netlify.app') || configured.includes(h);
}
