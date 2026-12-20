import 'server-only';
import { formatPrice } from './format';
import { getIntegration } from './integrations';
import { adminClient } from './supabase-server';

// E-mails transacionais (Resend). Usa a conta Resend da loja, se ligada; senão a da plataforma
// (RESEND_API_KEY + RESEND_FROM). Sem nenhuma, não envia (fica no log) — nunca bloqueia a encomenda.

type Kind = 'placed' | 'paid' | 'shipped';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

const TITLES: Record<Kind, string> = { placed: 'Obrigado pela sua encomenda', paid: 'Pagamento confirmado', shipped: 'Encomenda enviada' };
const SUBJECTS: Record<Kind, string> = { placed: 'Encomenda recebida', paid: 'Pagamento confirmado', shipped: 'A sua encomenda foi enviada' };

export async function sendOrderEmail(orderId: string, kind: Kind, orderUrl: string): Promise<void> {
  try {
    const admin = adminClient();
    const { data: o } = await admin.from('orders')
      .select('id, number, email, total_cents, shipping_address, store_id, stores (name, email), order_items (product_name, variant_label, quantity, total_cents), payments (method, status, mb_entity, mb_reference, expires_at, created_at), shipments (carrier, tracking_number, tracking_url, created_at, deleted_at)')
      .eq('id', orderId).single();
    if (!o) return;
    const store = o.stores as unknown as { name: string; email: string | null };

    const s = await sender(o.store_id, store.name);
    if (!s) {
      console.info(`[email] ${kind} da encomenda ${o.number} não enviado: Resend não configurado.`);
      return;
    }
    const { apiKey, from } = s;

    const payment = [...(o.payments as { method: string; status: string; mb_entity: string | null; mb_reference: string | null; expires_at: string | null; created_at: string }[])]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    const number = `#${String(o.number).padStart(5, '0')}`;
    const items = (o.order_items as { product_name: string; variant_label: string | null; quantity: number; total_cents: number }[])
      .map((i) => `<tr><td style="padding:6px 0">${i.quantity} × ${esc(i.product_name)}${i.variant_label ? ` <span style="color:#64748b">(${esc(i.variant_label)})</span>` : ''}</td><td style="text-align:right">${formatPrice(i.total_cents)}</td></tr>`)
      .join('');
    const mb = kind === 'placed' && payment?.method === 'multibanco' && payment.mb_reference
      ? `<div style="background:#eff6ff;border-radius:12px;padding:16px;margin:16px 0"><strong>Pagamento por Multibanco</strong><br>
         Entidade: <strong>${esc(payment.mb_entity)}</strong><br>Referência: <strong>${esc(payment.mb_reference.replace(/(\d{3})(?=\d)/g, '$1 '))}</strong><br>
         Valor: <strong>${formatPrice(o.total_cents)}</strong></div>`
      : '';
    const shipment = [...((o.shipments ?? []) as { carrier: string; tracking_number: string | null; tracking_url: string | null; created_at: string; deleted_at: string | null }[])]
      .filter((x) => !x.deleted_at).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    const carrier = shipment ? ({ ctt: 'CTT', dpd: 'DPD', gls: 'GLS', pickup: 'levantamento', other: 'transportadora' } as Record<string, string>)[shipment.carrier] ?? shipment.carrier : '';
    const tracking = kind === 'shipped' && shipment?.tracking_number
      ? `<div style="background:#eff6ff;border-radius:12px;padding:16px;margin:16px 0">Transportadora: <strong>${esc(carrier)}</strong><br>
         Número de seguimento: <strong>${esc(shipment.tracking_number)}</strong>
         ${shipment.tracking_url ? `<br><a href="${esc(shipment.tracking_url)}" style="color:#1d4ed8">Seguir o envio</a>` : ''}</div>`
      : '';
    const intro = kind === 'shipped'
      ? shipment?.carrier === 'pickup' ? 'A sua encomenda está pronta para levantamento.' : 'Boas notícias: a sua encomenda já está a caminho.'
      : kind === 'paid'
      ? 'Recebemos o seu pagamento. A encomenda já está a ser preparada.'
      : payment?.method === 'multibanco' ? 'Recebemos a sua encomenda. Pague com a referência abaixo para a confirmarmos.'
      : 'Recebemos a sua encomenda. Assim que o pagamento for confirmado, começamos a prepará-la.';

    const html = `<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:auto;color:#0f172a">
      <h1 style="font-size:22px">${TITLES[kind]} ${number}</h1>
      <p>${intro}</p>${mb}${tracking}
      <table style="width:100%;border-collapse:collapse;font-size:14px">${items}
        <tr><td style="padding-top:10px;border-top:1px solid #e2e8f0"><strong>Total (IVA incluído)</strong></td>
        <td style="padding-top:10px;border-top:1px solid #e2e8f0;text-align:right"><strong>${formatPrice(o.total_cents)}</strong></td></tr></table>
      <p><a href="${esc(orderUrl)}" style="display:inline-block;background:#0f172a;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none">Ver a encomenda</a></p>
      <p style="color:#64748b;font-size:12px">${esc(store.name)}${store.email ? ` · ${esc(store.email)}` : ''}</p></div>`;

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `${o.id}-${kind}` },
      body: JSON.stringify({ from, to: [o.email], reply_to: store.email ?? undefined, subject: `${SUBJECTS[kind]} ${number} · ${store.name}`, html }),
    });
    if (!res.ok) console.error(`[email] Resend ${res.status}: ${(await res.text()).slice(0, 200)}`);
  } catch (err) {
    console.error('[email] falhou:', err);
  }
}

// Conta Resend da loja (se ligada) ou da plataforma.
export async function sender(storeId: string, storeName: string): Promise<{ apiKey: string; from: string } | null> {
  const resend = await getIntegration(storeId, 'resend');
  const apiKey = resend?.secrets.api_key ?? resend?.secrets.value ?? process.env.RESEND_API_KEY;
  const from = resend?.config.account_id
    ? `${storeName} <encomendas@${resend.config.account_id}>`
    : process.env.RESEND_FROM ? `${storeName} <${process.env.RESEND_FROM}>` : null;
  return apiKey && from ? { apiKey, from } : null;
}

/** E-mails da conta de cliente: confirmar o registo ou definir nova palavra-passe. Devolve false se não saiu. */
export async function sendAccountEmail(store: { id: string; name: string; email: string | null }, to: string,
  kind: 'confirm' | 'recovery', link: string): Promise<boolean> {
  const s = await sender(store.id, store.name);
  if (!s) return false;
  const [subject, title, text, button] = kind === 'confirm'
    ? ['Confirme o seu e-mail', 'Bem-vindo(a)!', 'Confirme o seu e-mail para ativar a conta. Depois disso, encontra todas as suas encomendas em "A minha conta".', 'Confirmar e-mail']
    : ['Nova palavra-passe', 'Definir nova palavra-passe', 'Recebemos um pedido para mudar a palavra-passe da sua conta. Se não foi você, ignore este e-mail.', 'Definir palavra-passe'];
  const html = `<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:auto;color:#0f172a">
    <h1 style="font-size:22px">${title}</h1><p>${text}</p>
    <p><a href="${esc(link)}" style="display:inline-block;background:#0f172a;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none">${button}</a></p>
    <p style="color:#64748b;font-size:12px">O link é de uso único e expira em 1 hora.<br>${esc(store.name)}${store.email ? ` · ${esc(store.email)}` : ''}</p></div>`;
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${s.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: s.from, to: [to], reply_to: store.email ?? undefined, subject: `${subject} · ${store.name}`, html }),
    });
    if (!res.ok) console.error(`[email] Resend ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return res.ok;
  } catch (err) {
    console.error('[email] falhou:', err);
    return false;
  }
}

/** A loja consegue enviar e-mails (Resend da loja ou da plataforma)? Evita prometer recibos que não saem. */
export async function canSendEmail(storeId: string): Promise<boolean> {
  if (process.env.RESEND_API_KEY && process.env.RESEND_FROM) return true;
  const resend = await getIntegration(storeId, 'resend');
  return Boolean((resend?.secrets.api_key ?? resend?.secrets.value) && resend?.config.account_id);
}
