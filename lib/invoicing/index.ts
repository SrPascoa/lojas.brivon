import 'server-only';
import { getIntegration } from '../integrations';
import { hasFeature } from '../plans';
import { orderUrlFor } from '../payments';
import { adminClient } from '../supabase-server';
import { sendInvoiceEmail } from './email';
import { invoiceXpress } from './invoicexpress';
import { moloni } from './moloni';
import { InvoicingError, type CreditNoteInput, type InvoiceInput, type InvoicingProvider } from './types';

// Faturação automática: quando uma encomenda é paga, emite a fatura-recibo no programa
// certificado da loja (Moloni ou InvoiceXpress). Nunca bloqueia a venda: se falhar, fica
// "failed" com o motivo no painel e a equipa tenta de novo.

export type InvoicingProviderName = 'moloni' | 'invoicexpress';
export const INVOICING_PROVIDERS: InvoicingProviderName[] = ['moloni', 'invoicexpress'];

const PAYMENT_LABEL: Record<string, string> = {
  card: 'Cartão', apple_pay: 'Cartão', google_pay: 'Cartão', mbway: 'MB WAY', multibanco: 'Multibanco',
};
const ZONE: Record<string, string> = { 'PT-20': 'PT-AC', 'PT-30': 'PT-MA' };

async function providerFor(storeId: string, only?: InvoicingProviderName): Promise<{ name: InvoicingProviderName; api: InvoicingProvider } | null> {
  for (const name of only ? [only] : INVOICING_PROVIDERS) {
    const it = await getIntegration(storeId, name);
    if (!it) continue;
    const s = it.secrets;
    if (name === 'moloni') {
      return { name, api: moloni({ client_id: s.client_id, client_secret: s.client_secret, username: s.username, password: s.password }, it.config.account_id) };
    }
    const apiKey = s.api_key ?? s.value;
    if (!it.config.account_id || !apiKey) throw new InvoicingError('Indique o nome da conta e a API key do InvoiceXpress.');
    return { name, api: invoiceXpress(it.config.account_id, apiKey) };
  }
  return null;
}

/** A loja tem um programa de faturação ligado (e o plano Brivon inclui faturação automática)? */
export async function invoicingConfigured(storeId: string): Promise<boolean> {
  if (!(await hasFeature(storeId, 'invoicing'))) return false;
  try { return Boolean(await providerFor(storeId)); } catch { return true; }
}

type IssueOutcome = { ok: true; number: string } | { ok: false; error: string } | { skipped: true };

/**
 * Emite a fatura de uma encomenda paga. Idempotente: a reserva na BD (invoice_claim) garante
 * uma única emissão mesmo com webhook e página de confirmação em simultâneo.
 * `retry`: a equipa pede de novo depois de uma falha.
 */
export async function issueInvoice(orderId: string, retry = false): Promise<IssueOutcome> {
  const admin = adminClient();
  const { data: o } = await admin.from('orders')
    .select(`id, store_id, number, email, nif, total_cents, shipping_cents, tax_mode, tax_region, billing_address,
      invoice_provider, invoice_external_id,
      order_items (sku, product_name, variant_label, quantity, unit_price_cents, discount_cents, tax_rate_bp),
      payments (method, status, paid_at, provider_payment_id)`)
    .eq('id', orderId).single();
  if (!o) return { skipped: true };
  // Plano sem faturação automática (ex.: desceu para o Essencial): a empresa fatura à mão.
  if (!(await hasFeature(o.store_id, 'invoicing'))) return { skipped: true };

  // Sem programa ligado: não há nada a fazer. Ligado mas mal configurado: fica "failed" com o motivo.
  let provider: Awaited<ReturnType<typeof providerFor>> = null;
  let configError: string | null = null;
  try {
    provider = await providerFor(o.store_id, (o.invoice_provider as InvoicingProviderName | null) ?? undefined);
  } catch (err) {
    configError = (err as Error).message;
  }
  if (!provider && !configError) return { skipped: true };
  if (o.payments.some((p) => p.status === 'succeeded' && p.provider_payment_id?.startsWith('sandbox_'))) {
    return { ok: false, error: 'Pagamento simulado (modo de teste): não se emitem faturas reais.' };
  }

  const { data: claimed } = await admin.rpc('invoice_claim', { p_order_id: orderId, p_retry: retry });
  if (!claimed) return { skipped: true };

  const save = (fields: Record<string, unknown>) => admin.from('orders').update(fields).eq('id', orderId);
  try {
    if (!provider) throw new InvoicingError(configError!);
    const input = await buildInput(o as unknown as OrderRow);
    const name = provider.name;
    const res = await provider.api.issue(input, o.invoice_external_id, async (id) => {
      await save({ invoice_provider: name, invoice_external_id: id });
    });
    await save({
      invoice_provider: name, invoice_external_id: res.externalId, invoice_number: res.number,
      invoice_status: 'issued', invoice_error: null, invoice_issued_at: new Date().toISOString(),
    });
    // A fatura já está emitida: uma falha no e-mail não a marca como falhada.
    await orderUrlFor(orderId)
      .then((url) => sendInvoiceEmail(orderId, res.number, url.replace(/(\/encomenda\/[^/?]+)/, '$1/fatura')))
      .catch((err) => console.error('[faturação] e-mail:', err));
    return { ok: true, number: res.number };
  } catch (err) {
    const message = err instanceof InvoicingError ? err.message : `Erro inesperado: ${(err as Error).message}`;
    console.error(`[faturação] encomenda ${o.number}:`, message);
    await save({ invoice_status: 'failed', invoice_error: message.slice(0, 500) });
    return { ok: false, error: message };
  }
}

type OrderRow = {
  id: string; store_id: string; number: number; email: string; nif: string | null; total_cents: number; shipping_cents: number;
  tax_mode: string; tax_region: string; billing_address: Record<string, string>;
  order_items: { id?: string; sku: string; product_name: string; variant_label: string | null; quantity: number; unit_price_cents: number; discount_cents: number; tax_rate_bp: number }[];
  payments: { method: string; status: string; paid_at: string | null; provider_payment_id: string | null }[];
};

async function buildInput(o: OrderRow): Promise<InvoiceInput> {
  const exportSale = o.tax_mode === 'export';
  const net = (grossCents: number, bp: number) => grossCents / 100 / (1 + bp / 10000);
  const lines: InvoiceInput['lines'] = o.order_items.map((i) => {
    const bp = exportSale ? 0 : i.tax_rate_bp;
    return {
      reference: i.sku, name: i.variant_label ? `${i.product_name} (${i.variant_label})` : i.product_name,
      quantity: i.quantity, unitNet: net(i.unit_price_cents, bp),
      discountPct: i.discount_cents ? (i.discount_cents / (i.unit_price_cents * i.quantity)) * 100 : 0,
      ratePct: bp / 100,
    };
  });
  if (o.shipping_cents > 0) {
    const { data: bp } = exportSale ? { data: 0 } : await adminClient().rpc('resolve_tax_rate', {
      p_store_id: o.store_id, p_region: o.tax_region, p_class: 'normal',
    });
    const rate = Number(bp ?? 0);
    lines.push({ reference: 'PORTES', name: 'Portes de envio', quantity: 1, unitNet: net(o.shipping_cents, rate), discountPct: 0, ratePct: rate / 100, service: true });
  }

  const b = o.billing_address ?? {};
  const paid = o.payments.find((p) => p.status === 'succeeded') ?? o.payments[0];
  const nif = o.nif?.replace(/\s/g, '') || null;
  return {
    orderId: o.id,
    reference: `#${String(o.number).padStart(5, '0')}`,
    date: new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon' }).format(new Date()),
    email: o.email,
    customer: {
      name: b.name || (nif ? o.email : 'Consumidor final'), nif,
      address: [b.line1, b.line2].filter(Boolean).join(', ') || 'Desconhecido',
      postalCode: b.postal_code ?? '', city: b.city ?? '', country: (b.country ?? 'PT').toUpperCase(),
    },
    taxZone: ZONE[o.tax_region] ?? o.tax_region,
    exemption: exportSale ? 'M05' : null,
    lines,
    totalCents: o.total_cents,
    paymentLabel: paid ? (PAYMENT_LABEL[paid.method] ?? 'Outro') : 'Cartão-oferta',
  };
}

/** Link temporário para o PDF da fatura (gerado no fornecedor a cada pedido; não guardamos URLs que expiram). */
export async function invoicePdfUrl(orderId: string): Promise<string | null> {
  const { data: o } = await adminClient().from('orders')
    .select('store_id, invoice_provider, invoice_external_id, invoice_status').eq('id', orderId).single();
  if (!o?.invoice_external_id || o.invoice_status !== 'issued') return null;
  const provider = await providerFor(o.store_id, o.invoice_provider as InvoicingProviderName);
  return provider ? provider.api.pdfUrl(o.invoice_external_id) : null;
}

/** "Testar ligação" no painel. */
export async function testInvoicing(storeId: string, name: InvoicingProviderName): Promise<{ ok?: string; error?: string }> {
  try {
    const provider = await providerFor(storeId, name);
    if (!provider) return { error: 'Guarde primeiro as credenciais.' };
    return { ok: await provider.api.test() };
  } catch (err) {
    return { error: err instanceof InvoicingError ? err.message : `Não foi possível ligar: ${(err as Error).message}` };
  }
}

/** Resposta das rotas "…/fatura": redireciona para o PDF no programa de faturação. */
export async function invoicePdfRedirect(orderId: string): Promise<Response> {
  try {
    const url = await invoicePdfUrl(orderId);
    if (url) return Response.redirect(url, 302);
    return new Response('A fatura ainda não foi emitida.', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  } catch (err) {
    console.error('[faturação] PDF:', err);
    return new Response(err instanceof InvoicingError ? err.message : 'Não foi possível obter a fatura. Tente mais tarde.',
      { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': '60' } });
  }
}

/**
 * Emite a nota de crédito de um reembolso concluído, quando a encomenda já tinha fatura emitida.
 * Idempotente (credit_note_claim): se a devolução indicou artigos, credita esses artigos;
 * num reembolso parcial sem artigos específicos, reparte proporcionalmente pelas linhas e taxas de IVA.
 */
export async function issueCreditNote(refundId: string, retry = false): Promise<IssueOutcome> {
  const admin = adminClient();
  const { data: ref } = await admin.from('refunds')
    .select('id, order_id, store_id, amount_cents, reason, return_id, credit_note_external_id, status')
    .eq('id', refundId).single();
  if (!ref || ref.status !== 'succeeded') return { skipped: true };

  const { data: o } = await admin.from('orders')
    .select(`id, store_id, number, email, nif, total_cents, shipping_cents, tax_mode, tax_region, billing_address,
      invoice_provider, invoice_external_id, invoice_number, invoice_status,
      order_items (id, sku, product_name, variant_label, quantity, unit_price_cents, discount_cents, total_cents, tax_rate_bp),
      payments (method, status, paid_at, provider_payment_id)`)
    .eq('id', ref.order_id).single();
  if (!o || o.invoice_status !== 'issued' || !o.invoice_external_id) return { skipped: true };

  let provider: Awaited<ReturnType<typeof providerFor>> = null;
  let configError: string | null = null;
  try {
    provider = await providerFor(o.store_id, (o.invoice_provider as InvoicingProviderName | null) ?? undefined);
  } catch (err) {
    configError = (err as Error).message;
  }
  if (!provider && !configError) return { skipped: true };

  const { data: claimed } = await admin.rpc('credit_note_claim', { p_refund_id: refundId, p_retry: retry });
  if (!claimed) return { skipped: true };

  const save = (fields: Record<string, unknown>) => admin.from('refunds').update(fields).eq('id', refundId);
  try {
    if (!provider) throw new InvoicingError(configError!);
    const base = await buildInput(o as unknown as OrderRow);
    let lines = base.lines;

    if (ref.return_id) {
      const { data: retItems } = await admin.from('return_items')
        .select('order_item_id, quantity').eq('return_id', ref.return_id).is('deleted_at', null);
      if (retItems?.length) {
        const qtyByItem = new Map(retItems.map((ri) => [ri.order_item_id as string, ri.quantity as number]));
        const exportSale = o.tax_mode === 'export';
        const net = (grossCents: number, bp: number) => grossCents / 100 / (1 + bp / 10000);
        const itemLines: InvoiceInput['lines'] = [];
        let itemsGross = 0;
        for (const item of o.order_items) {
          const q = qtyByItem.get(item.id);
          if (!q) continue;
          const bp = exportSale ? 0 : item.tax_rate_bp;
          itemsGross += Math.round((item.total_cents * q) / item.quantity);
          itemLines.push({
            reference: item.sku, name: item.variant_label ? `${item.product_name} (${item.variant_label})` : item.product_name,
            quantity: q, unitNet: net(item.unit_price_cents, bp),
            discountPct: item.discount_cents ? (item.discount_cents / (item.unit_price_cents * item.quantity)) * 100 : 0,
            ratePct: bp / 100,
          });
        }
        const shipLine = base.lines.find((l) => l.reference === 'PORTES');
        if (shipLine && ref.amount_cents > itemsGross && o.shipping_cents > 0) {
          const shipShare = Math.min(1, (ref.amount_cents - itemsGross) / o.shipping_cents);
          itemLines.push({ ...shipLine, unitNet: shipLine.unitNet * shipShare });
        }
        if (itemLines.length) lines = itemLines;
      }
    } else if (ref.amount_cents < o.total_cents && o.total_cents > 0) {
      const ratio = ref.amount_cents / o.total_cents;
      lines = base.lines.map((l) => ({ ...l, unitNet: l.unitNet * ratio }));
    }

    const input: CreditNoteInput = {
      ...base,
      lines,
      totalCents: ref.amount_cents,
      refundId: ref.id,
      originalExternalId: o.invoice_external_id,
      originalNumber: o.invoice_number,
      reason: ref.reason || 'Devolução / reembolso de encomenda',
    };
    const res = await provider.api.issueCreditNote(input, ref.credit_note_external_id, async (id) => {
      await save({ credit_note_external_id: id });
    });
    await save({
      credit_note_external_id: res.externalId, credit_note_number: res.number,
      credit_note_status: 'issued', credit_note_error: null,
    });
    return { ok: true, number: res.number };
  } catch (err) {
    const message = err instanceof InvoicingError ? err.message : `Erro inesperado: ${(err as Error).message}`;
    console.error(`[faturação] nota de crédito ${refundId}:`, message);
    await save({ credit_note_status: 'failed', credit_note_error: message.slice(0, 500) });
    return { ok: false, error: message };
  }
}

export async function creditNotePdfRedirect(refundId: string): Promise<Response> {
  try {
    const { data: ref } = await adminClient().from('refunds')
      .select('store_id, credit_note_external_id, credit_note_status, orders (invoice_provider)')
      .eq('id', refundId).single();
    const invProvider = (ref?.orders as unknown as { invoice_provider: InvoicingProviderName | null } | null)?.invoice_provider;
    if (!ref?.credit_note_external_id || ref.credit_note_status !== 'issued' || !invProvider) {
      return new Response('A nota de crédito ainda não foi emitida.', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
    const provider = await providerFor(ref.store_id, invProvider);
    const url = provider ? await provider.api.pdfUrl(ref.credit_note_external_id) : null;
    if (url) return Response.redirect(url, 302);
    return new Response('Nota de crédito indisponível.', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  } catch (err) {
    console.error('[faturação] PDF nota de crédito:', err);
    return new Response(err instanceof InvoicingError ? err.message : 'Não foi possível obter a nota de crédito.',
      { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': '60' } });
  }
}
