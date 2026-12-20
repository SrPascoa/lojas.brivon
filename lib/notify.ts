import 'server-only';
import { sender } from './email';
import { formatPrice } from './format';
import { adminClient } from './supabase-server';

// E-mails de devoluções, reembolsos, lembretes e alertas para a equipa. Usam a mesma conta
// Resend que os e-mails de encomenda (da loja ou da plataforma). Nunca lançam erro: um e-mail
// que não sai não pode estragar a operação que o originou.

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
export const orderNo = (n: number) => `#${String(n).padStart(5, '0')}`;
const siteUrl = () => (process.env.SITE_URL ?? 'http://localhost:3000').replace(/\/$/, '');

type StoreInfo = { id: string; name: string; email: string | null };

export type Mail = {
  subject: string;
  title: string;
  /** Texto simples (é escapado). */
  intro: string;
  /** HTML já escapado (tabelas, caixas). */
  html?: string;
  button?: { text: string; href: string };
  /** HTML já escapado, em letra pequena no fim (ex.: link para deixar de receber). */
  footer?: string;
  idempotencyKey?: string;
};

export async function sendStoreEmail(store: StoreInfo, to: string, mail: Mail): Promise<boolean> {
  try {
    const s = await sender(store.id, store.name);
    if (!s) {
      console.info(`[email] "${mail.subject}" não enviado: Resend não configurado.`);
      return false;
    }
    const html = `<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:auto;color:#0f172a">
      <h1 style="font-size:22px">${esc(mail.title)}</h1><p>${esc(mail.intro)}</p>${mail.html ?? ''}
      ${mail.button ? `<p><a href="${esc(mail.button.href)}" style="display:inline-block;background:#0f172a;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none">${esc(mail.button.text)}</a></p>` : ''}
      <p style="color:#64748b;font-size:12px">${esc(store.name)}${store.email ? ` · ${esc(store.email)}` : ''}${mail.footer ? `<br>${mail.footer}` : ''}</p></div>`;
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${s.apiKey}`, 'Content-Type': 'application/json',
        ...(mail.idempotencyKey ? { 'Idempotency-Key': mail.idempotencyKey } : {}),
      },
      body: JSON.stringify({ from: s.from, to: [to], reply_to: store.email ?? undefined, subject: `${mail.subject} · ${store.name}`, html }),
    });
    if (!res.ok) console.error(`[email] Resend ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return res.ok;
  } catch (err) {
    console.error('[email] falhou:', err);
    return false;
  }
}

/** E-mail em nome da Brivon (registo de empresas, avisos de plano). Precisa de RESEND_API_KEY + RESEND_FROM. */
export async function sendPlatformEmail(to: string, mail: Mail): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM;
  if (!apiKey || !from) {
    console.info(`[email] "${mail.subject}" não enviado: Resend da plataforma não configurado.`);
    return false;
  }
  try {
    const html = `<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:auto;color:#0f172a">
      <h1 style="font-size:22px">${esc(mail.title)}</h1><p>${esc(mail.intro)}</p>${mail.html ?? ''}
      ${mail.button ? `<p><a href="${esc(mail.button.href)}" style="display:inline-block;background:linear-gradient(90deg,#f09018,#0078d8);color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none">${esc(mail.button.text)}</a></p>` : ''}
      <p style="color:#64748b;font-size:12px">Lojas Brivon${mail.footer ? `<br>${mail.footer}` : ''}</p></div>`;
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json',
        ...(mail.idempotencyKey ? { 'Idempotency-Key': mail.idempotencyKey } : {}),
      },
      body: JSON.stringify({ from: `Lojas Brivon <${from}>`, to: [to], subject: mail.subject, html }),
    });
    if (!res.ok) console.error(`[email] Resend ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return res.ok;
  } catch (err) {
    console.error('[email] falhou:', err);
    return false;
  }
}

/** Endereço público da loja: domínio próprio verificado, ou SITE_URL/<slug>. */
export async function storeUrlFor(storeId: string): Promise<string> {
  const { data } = await adminClient().from('stores')
    .select('slug, store_domains (hostname, is_primary, verified_at, deleted_at)').eq('id', storeId).single();
  const domains = (data?.store_domains ?? []) as { hostname: string; is_primary: boolean; verified_at: string | null; deleted_at: string | null }[];
  const domain = domains.find((d) => d.is_primary && d.verified_at && !d.deleted_at)?.hostname;
  return domain ? `https://${domain}` : `${siteUrl()}/${data?.slug}`;
}

export const box = (inner: string) => `<div style="background:#eff6ff;border-radius:12px;padding:16px;margin:16px 0">${inner}</div>`;

async function orderInfo(orderId: string) {
  const { data } = await adminClient().from('orders')
    .select('id, number, email, access_token, total_cents, store_id, stores (id, name, email, slug)').eq('id', orderId).single();
  if (!data) return null;
  return { ...data, store: data.stores as unknown as StoreInfo & { slug: string } };
}

const REASONS: Record<string, string> = {
  desistencia: 'Desistência (14 dias)', tamanho: 'Tamanho ou medida', defeito: 'Defeito ou danificado', errado: 'Artigo errado', outro: 'Outro motivo',
};
export const RETURN_REASONS = REASONS;

// ----------------------------------------------------------------------------- Cliente

export async function sendRefundEmail(orderId: string, refundId: string, amountCents: number, orderUrl: string) {
  const o = await orderInfo(orderId);
  if (!o) return;
  await sendStoreEmail(o.store, o.email, {
    subject: `Reembolso da encomenda ${orderNo(o.number)}`,
    title: `Reembolso de ${formatPrice(amountCents)}`,
    intro: 'Devolvemos o valor pelo mesmo meio de pagamento que usou. Conforme o banco, pode demorar até 10 dias úteis a aparecer na sua conta.',
    button: { text: 'Ver a encomenda', href: orderUrl },
    idempotencyKey: `refund-${refundId}`,
  });
}

export async function sendReturnEmail(returnId: string, kind: 'requested' | 'approved' | 'rejected' | 'received', orderUrl: string) {
  const db = adminClient();
  const { data: r } = await db.from('return_requests')
    .select('id, order_id, reason, customer_note, staff_reply, return_items (quantity, order_items (product_name, variant_label))').eq('id', returnId).single();
  if (!r) return;
  const o = await orderInfo(r.order_id);
  if (!o) return;
  const { data: store } = await db.from('stores').select('legal_name, address').eq('id', o.store.id).single();
  const items = (r.return_items as unknown as { quantity: number; order_items: { product_name: string; variant_label: string | null } }[])
    .map((i) => `<li>${i.quantity} × ${esc(i.order_items.product_name)}${i.order_items.variant_label ? ` (${esc(i.order_items.variant_label)})` : ''}</li>`).join('');
  const list = `<ul style="padding-left:18px">${items}</ul>`;
  const n = orderNo(o.number);
  const a = (store?.address ?? {}) as Record<string, string>;
  const address = [store?.legal_name || o.store.name, a.line1, a.line2, [a.postal_code, a.city].filter(Boolean).join(' ')].filter(Boolean).map(esc).join('<br>');
  const reply = r.staff_reply ? box(`<strong>Mensagem da loja</strong><br>${esc(r.staff_reply)}`) : '';

  const mails: Record<typeof kind, Mail> = {
    requested: {
      subject: `Pedido de devolução da encomenda ${n}`, title: 'Recebemos o seu pedido de devolução',
      intro: 'Vamos analisá-lo e responder em breve com as instruções para o envio.', html: list,
    },
    approved: {
      subject: `Devolução aprovada · encomenda ${n}`, title: 'Devolução aprovada',
      intro: 'Embale os artigos com cuidado e envie-os para a morada abaixo. Indique o número da encomenda no volume. Reembolsamos assim que os recebermos.',
      html: list + (address ? box(`<strong>Morada de devolução</strong><br>${address}`) : '') + reply,
    },
    rejected: {
      subject: `Pedido de devolução · encomenda ${n}`, title: 'Não foi possível aceitar a devolução',
      intro: 'Analisámos o seu pedido, mas não o podemos aceitar. Se tiver dúvidas, responda a este e-mail.', html: list + reply,
    },
    received: {
      subject: `Devolução recebida · encomenda ${n}`, title: 'Recebemos os artigos devolvidos',
      intro: 'Obrigado. O reembolso segue pelo mesmo meio de pagamento que usou.', html: list,
    },
  };
  await sendStoreEmail(o.store, o.email, { ...mails[kind], button: { text: 'Ver a encomenda', href: orderUrl }, idempotencyKey: `return-${r.id}-${kind}` });

  // A equipa também é avisada dos pedidos novos.
  if (kind === 'requested' && o.store.email) {
    await sendStoreEmail(o.store, o.store.email, {
      subject: `Novo pedido de devolução ${n}`, title: `Pedido de devolução da encomenda ${n}`,
      intro: `Motivo: ${REASONS[r.reason] ?? r.reason}.${r.customer_note ? ` Nota do cliente: “${r.customer_note}”` : ''}`,
      html: list, button: { text: 'Abrir no painel', href: `${siteUrl()}/painel/${o.store.id}/encomendas/${o.id}` },
      idempotencyKey: `return-${r.id}-staff`,
    });
  }
}

// ----------------------------------------------------------------------------- Equipa

/** Nova encomenda paga, com aviso das variantes que ficaram com pouco stock. */
export async function sendStaffOrderAlert(orderId: string) {
  const db = adminClient();
  const { data: o } = await db.from('orders')
    .select('id, number, total_cents, email, store_id, stores (id, name, email, settings), order_items (product_name, variant_label, quantity, variant_id)')
    .eq('id', orderId).single();
  if (!o) return;
  const store = o.stores as unknown as StoreInfo & { settings: Record<string, unknown> };
  if (!store.email || store.settings?.staff_alerts === false) return;
  const items = o.order_items as { product_name: string; variant_label: string | null; quantity: number; variant_id: string }[];
  const { data: variants } = await db.from('product_variants')
    .select('id, sku, stock_on_hand, stock_reserved, low_stock_threshold').in('id', items.map((i) => i.variant_id));
  const low = (variants ?? []).filter((v) => v.stock_on_hand - v.stock_reserved <= v.low_stock_threshold);
  const lines = items.map((i) => `<li>${i.quantity} × ${esc(i.product_name)}${i.variant_label ? ` (${esc(i.variant_label)})` : ''}</li>`).join('');
  const lowHtml = low.length
    ? box(`<strong>Stock baixo</strong><br>${low.map((v) => `${esc(v.sku)}: ${Math.max(0, v.stock_on_hand - v.stock_reserved)} disponíveis`).join('<br>')}`)
    : '';
  await sendStoreEmail(store, store.email, {
    subject: `Nova encomenda ${orderNo(o.number)} (${formatPrice(o.total_cents)})`,
    title: `Nova encomenda paga ${orderNo(o.number)}`,
    intro: `${o.email} pagou ${formatPrice(o.total_cents)}. Prepare o envio.`,
    html: `<ul style="padding-left:18px">${lines}</ul>${lowHtml}`,
    button: { text: 'Abrir no painel', href: `${siteUrl()}/painel/${store.id}/encomendas/${o.id}` },
    footer: 'Pode desligar estes avisos em Definições da loja.',
    idempotencyKey: `staff-order-${o.id}`,
  });
}

/** Aviso autónomo de stock baixo (ex.: após acerto manual no painel). */
export async function sendStaffLowStockAlert(storeId: string, variantId: string) {
  const db = adminClient();
  const [{ data: store }, { data: v }] = await Promise.all([
    db.from('stores').select('id, name, email, settings').eq('id', storeId).single(),
    db.from('product_variants').select('id, sku, stock_on_hand, stock_reserved, low_stock_threshold, product_id, products (name)')
      .eq('id', variantId).eq('store_id', storeId).single(),
  ]);
  if (!store?.email || (store.settings as Record<string, unknown> | null)?.staff_alerts === false || !v) return;
  const available = v.stock_on_hand - v.stock_reserved;
  if (available > v.low_stock_threshold) return;
  const productName = (v.products as unknown as { name: string } | null)?.name ?? v.sku;
  await sendStoreEmail(store, store.email, {
    subject: `Stock baixo: ${productName} (${v.sku})`,
    title: available <= 0 ? 'Artigo esgotado' : 'Aviso de stock baixo',
    intro: `${productName} (${v.sku}) ficou com ${Math.max(0, available)} unidade(s) disponível(eis) (limiar de alerta: ${v.low_stock_threshold}).`,
    button: { text: 'Gerir stock no painel', href: `${siteUrl()}/painel/${store.id}/produtos/${v.product_id}` },
    footer: 'Pode desligar estes avisos em Definições da loja.',
  });
}

/** Envia o cartão-oferta ao destinatário quando o e-mail foi indicado na emissão. */
export async function sendGiftCardEmail(cardId: string) {
  const db = adminClient();
  const { data: card } = await db.from('gift_cards')
    .select('id, store_id, code, initial_cents, recipient_email, recipient_name, note, expires_at, stores (id, name, email)')
    .eq('id', cardId).single();
  if (!card?.recipient_email) return;
  const store = card.stores as unknown as StoreInfo;
  const url = await storeUrlFor(card.store_id);
  const exp = card.expires_at ? `<br><span style="color:#64748b;font-size:12px">Válido até ${new Date(card.expires_at).toLocaleDateString('pt-PT')}</span>` : '';
  const note = card.note ? `<p style="font-style:italic;color:#334155">“${esc(card.note)}”</p>` : '';
  await sendStoreEmail(store, card.recipient_email, {
    subject: `Cartão-oferta de ${formatPrice(card.initial_cents)}`,
    title: card.recipient_name ? `Olá, ${card.recipient_name}! Tem um cartão-oferta` : 'Recebeu um cartão-oferta',
    intro: `Pode usar este código no checkout de ${store.name} numa ou em várias compras até esgotar o saldo.`,
    html: note + box(`<div style="text-align:center"><div style="font-size:13px;color:#64748b">Valor do cartão</div>
      <div style="font-size:26px;font-weight:700;margin:4px 0">${formatPrice(card.initial_cents)}</div>
      <div style="font-family:monospace;font-size:18px;letter-spacing:1px;background:#fff;display:inline-block;padding:8px 14px;border-radius:8px;border:1px solid #cbd5e1;margin-top:6px">${esc(card.code)}</div>${exp}</div>`),
    button: { text: 'Visitar a loja', href: url },
    idempotencyKey: `giftcard-${card.id}`,
  });
}
