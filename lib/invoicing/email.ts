import 'server-only';
import { sender } from '../email';
import { formatPrice } from '../format';
import { adminClient } from '../supabase-server';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Envia ao cliente o link da fatura emitida. Sem Resend configurado, não envia (a fatura fica na conta/página da encomenda). */
export async function sendInvoiceEmail(orderId: string, invoiceNumber: string, invoiceUrl: string): Promise<void> {
  try {
    const { data: o } = await adminClient().from('orders')
      .select('id, number, email, total_cents, store_id, stores (name, email)').eq('id', orderId).single();
    if (!o) return;
    const store = o.stores as unknown as { name: string; email: string | null };
    const s = await sender(o.store_id, store.name);
    if (!s) return;
    const number = `#${String(o.number).padStart(5, '0')}`;
    const html = `<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:auto;color:#0f172a">
      <h1 style="font-size:22px">Fatura da encomenda ${number}</h1>
      <p>A fatura-recibo <strong>${esc(invoiceNumber)}</strong> (${formatPrice(o.total_cents)}) da sua encomenda já está disponível.</p>
      <p><a href="${esc(invoiceUrl)}" style="display:inline-block;background:#0f172a;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none">Descarregar a fatura (PDF)</a></p>
      <p style="color:#64748b;font-size:12px">${esc(store.name)}${store.email ? ` · ${esc(store.email)}` : ''}</p></div>`;
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${s.apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `${o.id}-invoice` },
      body: JSON.stringify({ from: s.from, to: [o.email], reply_to: store.email ?? undefined, subject: `Fatura ${invoiceNumber} · ${store.name}`, html }),
    });
    if (!res.ok) console.error(`[email] Resend ${res.status}: ${(await res.text()).slice(0, 200)}`);
  } catch (err) {
    console.error('[email] fatura falhou:', err);
  }
}
