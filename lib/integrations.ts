import 'server-only';
import { cache } from 'react';
import { adminClient } from './supabase-server';

// Credenciais de cada loja (Supabase Vault). Só o servidor as lê, com a chave service_role.

export type Provider = 'stripe' | 'ifthenpay' | 'easypay' | 'moloni' | 'invoicexpress' | 'ctt' | 'dpd' | 'gls' | 'resend';
export type PaymentMethod = 'card' | 'apple_pay' | 'google_pay' | 'mbway' | 'multibanco';

export type Integration = {
  id: string;
  mode: 'test' | 'live';
  config: Record<string, string>;
  secrets: Record<string, string>;
};

// Aceita JSON, "chave=valor" / "chave: valor" por linha, ou chaves soltas reconhecidas pelo prefixo.
export function parseSecret(raw: string): Record<string, string> {
  const text = raw.trim();
  try {
    const json = JSON.parse(text);
    if (json && typeof json === 'object') {
      return Object.fromEntries(Object.entries(json).map(([k, v]) => [normalizeKey(k), String(v)]));
    }
  } catch { /* não é JSON */ }
  const out: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const l = line.trim();
    if (!l) continue;
    const m = l.match(/^([\w\s-]+?)\s*[:=]\s*(.+)$/);
    if (m && !/^(sk|rk|whsec|re)_/.test(l)) out[normalizeKey(m[1])] = m[2].trim();
    else if (/^sk_|^rk_/.test(l)) out.secret_key = l;
    else if (/^whsec_/.test(l)) out.webhook_secret = l;
    else if (/^re_/.test(l)) out.api_key = l;
    else out.value = l;
  }
  return out;
}

function normalizeKey(k: string): string {
  const key = k.toLowerCase().replace(/[\s-]+/g, '_');
  const aliases: Record<string, string> = {
    mbway: 'mbway_key', mb_way: 'mbway_key', mb_way_key: 'mbway_key',
    multibanco: 'mb_key', multibanco_key: 'mb_key', mb: 'mb_key',
    backoffice: 'backoffice_key', chave_backoffice: 'backoffice_key', backofficekey: 'backoffice_key',
    antiphishing: 'anti_phishing_key', anti_phishing: 'anti_phishing_key', apk: 'anti_phishing_key', chave_anti_phishing: 'anti_phishing_key',
    sk: 'secret_key', secret: 'secret_key', whsec: 'webhook_secret', api: 'api_key', key: 'api_key',
  };
  return aliases[key] ?? key;
}

// Integração ativa da loja: produção se existir, senão teste.
export async function getIntegration(storeId: string, provider: Provider): Promise<Integration | null> {
  const admin = adminClient();
  const { data } = await admin.from('store_integrations')
    .select('id, mode, config, secret_id, is_active')
    .eq('store_id', storeId).eq('provider', provider).eq('is_active', true).is('deleted_at', null)
    .not('secret_id', 'is', null);
  const row = (data ?? []).sort((a, b) => (a.mode === b.mode ? 0 : a.mode === 'live' ? -1 : 1))[0];
  if (!row) return null;
  const { data: secret } = await admin.rpc('get_store_integration_secret', {
    p_store_id: storeId, p_provider: provider, p_mode: row.mode,
  });
  if (!secret) return null;
  return { id: row.id, mode: row.mode, config: row.config ?? {}, secrets: parseSecret(secret as string) };
}

// Modo de teste local: deixa simular pagamentos sem contas ligadas. NUNCA ativar em produção.
export const paymentsSandbox = process.env.PAYMENTS_SANDBOX === 'true' && process.env.NODE_ENV !== 'production'
  || process.env.PAYMENTS_SANDBOX === 'force';

export type MethodOption = { method: PaymentMethod; label: string; detail: string; sandbox: boolean };

// cache(): o layout e a página da loja pedem os métodos no mesmo pedido.
export const availablePaymentMethods = cache(async (storeId: string): Promise<MethodOption[]> => {
  const [stripe, ifthenpay] = await Promise.all([getIntegration(storeId, 'stripe'), getIntegration(storeId, 'ifthenpay')]);
  const out: MethodOption[] = [];
  const hasStripe = Boolean(stripe?.secrets.secret_key);
  const hasMbway = Boolean(ifthenpay?.secrets.mbway_key);
  const hasMb = Boolean(ifthenpay?.secrets.mb_key);
  if (hasMbway || paymentsSandbox) out.push({ method: 'mbway', label: 'MB WAY', detail: 'Confirme na app em 4 minutos', sandbox: !hasMbway });
  if (hasMb || paymentsSandbox) out.push({ method: 'multibanco', label: 'Multibanco', detail: 'Entidade e referência para pagar em 3 dias', sandbox: !hasMb });
  if (hasStripe || paymentsSandbox) out.push({ method: 'card', label: 'Cartão, Apple Pay ou Google Pay', detail: 'Pagamento seguro com Stripe', sandbox: !hasStripe });
  return out;
});
