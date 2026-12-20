import 'server-only';
import { formatPrice } from './format';
import { box, esc, sendStoreEmail, storeUrlFor } from './notify';
import { hasFeature } from './plans';
import { adminClient } from './supabase-server';
import { assetUrl } from './supabase';

// Tarefas periódicas (rota /api/cron/tarefas, chamada a cada 15 min pela função agendada do
// Netlify). A BD escolhe e marca os destinatários; aqui só se escrevem e enviam os e-mails.

type Line = { name: string; quantity?: number; price_cents: number; label: string | null; image: string | null };

const lineHtml = (l: Line) => {
  const img = assetUrl(l.image);
  return `<tr><td style="padding:8px 0;width:64px">${img ? `<img src="${esc(img)}" alt="" width="56" height="56" style="border-radius:8px;object-fit:cover">` : ''}</td>
    <td style="padding:8px">${l.quantity ? `${l.quantity} × ` : ''}${esc(l.name)}${l.label ? ` <span style="color:#64748b">(${esc(l.label)})</span>` : ''}</td>
    <td style="text-align:right">${formatPrice(l.price_cents * (l.quantity ?? 1))}</td></tr>`;
};

async function storesById(ids: string[]) {
  const { data } = await adminClient().from('stores').select('id, name, email').in('id', [...new Set(ids)]);
  const urls = new Map(await Promise.all([...new Set(ids)].map(async (id) => [id, await storeUrlFor(id)] as const)));
  return new Map((data ?? []).map((s) => [s.id, { ...s, url: urls.get(s.id)! }]));
}

/** Lembretes de carrinho abandonado (1 h e 24 h). */
export async function runAbandonedCarts(): Promise<number> {
  const { data, error } = await adminClient().rpc('abandoned_carts_claim', { p_limit: 50 });
  if (error) throw new Error(error.message);
  const carts = (data ?? []) as { cart_id: string; store_id: string; email: string; token: string; stage: '1h' | '24h'; items: Line[] }[];
  if (!carts.length) return 0;
  const stores = await storesById(carts.map((c) => c.store_id));
  let sent = 0;
  for (const c of carts) {
    const store = stores.get(c.store_id);
    if (!store || !(await hasFeature(c.store_id, 'abandoned_cart'))) continue; // só nos planos com recuperação de carrinhos
    const q = `c=${c.cart_id}&t=${c.token}`;
    const ok = await sendStoreEmail(store, c.email, {
      subject: c.stage === '1h' ? 'Deixou artigos no cesto' : 'O seu cesto ainda está à espera',
      title: c.stage === '1h' ? 'Esqueceu-se de alguma coisa?' : 'Ainda a tempo',
      intro: c.stage === '1h'
        ? 'Guardámos o seu cesto. Pode terminar a compra quando quiser, mas o stock não fica reservado.'
        : 'Os artigos do seu cesto continuam disponíveis, por agora. Termine a compra antes que esgotem.',
      html: `<table style="width:100%;border-collapse:collapse;font-size:14px">${c.items.map(lineHtml).join('')}</table>`,
      button: { text: 'Voltar ao cesto', href: `${store.url}/carrinho/recuperar?${q}` },
      footer: `Não quer receber estes lembretes? <a href="${esc(`${store.url}/email/sair?tipo=carrinho&${q}`)}" style="color:#64748b">Deixar de receber</a>`,
      idempotencyKey: `cart-${c.cart_id}-${c.stage}`,
    });
    if (ok) sent++;
  }
  return sent;
}

/** Avisos "voltou a haver stock". */
export async function runStockAlerts(): Promise<number> {
  const { data, error } = await adminClient().rpc('stock_alerts_claim', { p_limit: 100 });
  if (error) throw new Error(error.message);
  const alerts = (data ?? []) as { id: string; store_id: string; email: string; token: string; product: string; slug: string;
    price_cents: number; label: string | null; image: string | null }[];
  if (!alerts.length) return 0;
  const stores = await storesById(alerts.map((a) => a.store_id));
  let sent = 0;
  for (const a of alerts) {
    const store = stores.get(a.store_id);
    if (!store) continue;
    const ok = await sendStoreEmail(store, a.email, {
      subject: `${a.product} voltou a estar disponível`,
      title: 'Voltou a haver stock',
      intro: `Pediu-nos para avisar: ${a.product}${a.label ? ` (${a.label})` : ''} já está disponível. As quantidades podem ser limitadas.`,
      html: box(`<table style="width:100%;border-collapse:collapse;font-size:14px">${lineHtml({ name: a.product, price_cents: a.price_cents, label: a.label, image: a.image })}</table>`),
      button: { text: 'Ver o produto', href: `${store.url}/produto/${a.slug}` },
      footer: `Recebeu este e-mail porque pediu um aviso de stock. <a href="${esc(`${store.url}/email/sair?tipo=stock&c=${a.id}&t=${a.token}`)}" style="color:#64748b">Não quero mais avisos</a>`,
      idempotencyKey: `stock-${a.id}`,
    });
    if (ok) sent++;
  }
  return sent;
}
