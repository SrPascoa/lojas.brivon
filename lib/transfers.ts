import 'server-only';
import { siteUrl } from './auth';
import { formatPrice } from './format';
import { box, esc, sendPlatformEmail } from './notify';
import { formatDate } from './painel';
import { adminClient } from './supabase-server';

// Planos Brivon pagos por transferência bancária (1 ano). As regras e os valores vivem na BD
// (migração 20261218000027); aqui ficam os dados bancários, os e-mails e a tarefa periódica.
//   BRIVON_IBAN         IBAN da Brivon. Sem um IBAN válido, a opção não aparece às empresas.
//   BRIVON_BANK_NAME    nome do banco (opcional)
//   BRIVON_ADMIN_EMAIL  quem recebe os pedidos e comprovativos

export type Transfer = {
  id: string; store_id: string; reference: string; plan_code: string;
  net_cents: number; vat_cents: number; amount_cents: number;
  status: 'pending' | 'confirmed' | 'rejected' | 'expired' | 'cancelled';
  expires_at: string; proof_path: string | null; proof_uploaded_at: string | null;
  rejection_reason: string | null; period_start: string | null; period_end: string | null; created_at: string;
};

export type BankDetails = { holder: string; iban: string; bank: string | null };

/** ISO 13616 (mod-97): um dígito trocado mandava o dinheiro para outra conta. */
export function validIban(iban: string): boolean {
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban) || (iban.startsWith('PT') && iban.length !== 25)) return false;
  let rest = 0;
  for (const c of iban.slice(4) + iban.slice(0, 4)) {
    for (const d of String(parseInt(c, 36))) rest = (rest * 10 + Number(d)) % 97;
  }
  return rest === 1;
}

export const groupIban = (iban: string) => iban.replace(/(.{4})/g, '$1 ').trim();

export function bankDetails(): BankDetails | null {
  const iban = (process.env.BRIVON_IBAN ?? '').replace(/\s+/g, '').toUpperCase();
  if (!iban) return null;
  if (!validIban(iban)) {
    console.error('[transferencias] BRIVON_IBAN inválido: a opção fica escondida.');
    return null;
  }
  return { holder: 'Brivon Unipessoal, Lda.', iban, bank: process.env.BRIVON_BANK_NAME || null };
}

const adminEmail = () => process.env.BRIVON_ADMIN_EMAIL || 'geral@brivon.pt';
const planUrl = (storeId: string) => `${siteUrl()}/painel/${storeId}/plano`;

/** E-mails de quem manda na loja (owner e administradores); sem nenhum, o e-mail da loja. */
async function storeContacts(storeId: string): Promise<{ name: string; emails: string[] }> {
  const admin = adminClient();
  const [{ data: store }, { data: members }] = await Promise.all([
    admin.from('stores').select('name, email').eq('id', storeId).single(),
    admin.from('store_members').select('user_id').eq('store_id', storeId).in('role', ['owner', 'admin']).is('deleted_at', null).limit(5),
  ]);
  const users = await Promise.all((members ?? []).map((m) => admin.auth.admin.getUserById(m.user_id)));
  const emails = [...new Set(users.map((u) => u.data.user?.email).filter((e): e is string => Boolean(e)))];
  return { name: store?.name ?? 'a sua loja', emails: emails.length ? emails : store?.email ? [store.email] : [] };
}

type Mail = Parameters<typeof sendPlatformEmail>[1];

/** Nunca lança: um e-mail que não sai não pode estragar a operação que o originou. */
async function notify(storeId: string, client: ((store: string) => Mail) | null, internal: ((store: string) => Mail) | null): Promise<number> {
  try {
    const { name, emails } = await storeContacts(storeId);
    const sends = client ? emails.map((to) => {
      const mail = client(name);
      return sendPlatformEmail(to, { ...mail, idempotencyKey: mail.idempotencyKey && `${mail.idempotencyKey}-${to}` });
    }) : [];
    if (internal) sends.push(sendPlatformEmail(adminEmail(), internal(name)));
    return (await Promise.all(sends)).filter(Boolean).length;
  } catch (err) {
    console.error('[transferencias] aviso não enviado:', err instanceof Error ? err.message : err);
    return 0;
  }
}

const rows = (list: [string, string][]) => box(`<table style="width:100%;font-size:14px">${list
  .map(([k, v]) => `<tr><td style="color:#64748b;padding:4px 12px 4px 0">${esc(k)}</td><td style="font-weight:600">${esc(v)}</td></tr>`).join('')}</table>`);

function paymentRows(reference: string, amountCents: number, expiresAt: string): string {
  const bank = bankDetails();
  return rows([
    ...(bank ? [['Titular', bank.holder], ...(bank.bank ? [['Banco', bank.bank]] : []), ['IBAN', groupIban(bank.iban)]] as [string, string][] : []),
    ['Referência (na descrição)', reference], ['Montante', formatPrice(amountCents)], ['Válido até', formatDate(expiresAt)],
  ]);
}

export const notifyRequest = (t: Transfer) => notify(t.store_id, (store) => ({
  subject: `Dados para pagamento ${t.reference}`,
  title: 'Dados para a transferência',
  intro: `Plano de 1 ano para ${store}. Escreva a referência na descrição da transferência: sem ela não conseguimos associar o pagamento.`,
  html: paymentRows(t.reference, t.amount_cents, t.expires_at),
  button: { text: 'Enviar o comprovativo', href: planUrl(t.store_id) },
  idempotencyKey: `transfer-request-${t.id}`,
}), (store) => ({
  subject: `Novo pedido de transferência ${t.reference}`, title: 'Novo pedido de transferência', intro: store,
  html: rows([['Referência', t.reference], ['Plano', t.plan_code], ['Montante', formatPrice(t.amount_cents)]]),
  button: { text: 'Ver na consola', href: `${siteUrl()}/developer/transferencias` }, idempotencyKey: `transfer-request-admin-${t.id}`,
}));

export const notifyProof = (t: Transfer) => notify(t.store_id, () => ({
  subject: `Comprovativo recebido ${t.reference}`, title: 'Comprovativo recebido',
  intro: 'Vamos confirmar a entrada do pagamento e avisamos assim que o plano estiver ativo.',
}), (store) => ({
  subject: `Comprovativo para confirmar ${t.reference}`, title: 'Comprovativo para confirmar', intro: store,
  html: rows([['Referência', t.reference], ['Montante', formatPrice(t.amount_cents)]]),
  button: { text: 'Confirmar na consola', href: `${siteUrl()}/developer/transferencias` },
}));

export const notifyConfirmed = (t: Transfer) => notify(t.store_id, (store) => ({
  subject: `Pagamento confirmado ${t.reference}`, title: 'Pagamento confirmado',
  intro: `Recebemos ${formatPrice(t.amount_cents)}. O plano de ${store} está pago até ${formatDate(t.period_end)}. A fatura segue em separado.`,
  button: { text: 'Abrir o painel', href: `${siteUrl()}/painel/${t.store_id}` }, idempotencyKey: `transfer-confirmed-${t.id}`,
}), null);

export const notifyRejected = (t: Transfer) => notify(t.store_id, () => ({
  subject: `Pagamento por confirmar ${t.reference}`, title: 'Não conseguimos confirmar o pagamento',
  intro: `Motivo: ${t.rejection_reason ?? ''}`,
  button: { text: 'Ver opções de pagamento', href: planUrl(t.store_id) }, idempotencyKey: `transfer-rejected-${t.id}`,
}), null);

/** Caduca pedidos, fecha anos terminados e envia os avisos (estes só entre as 9h e as 20h de Lisboa). */
export async function runTransferTasks(): Promise<Record<string, number>> {
  const admin = adminClient();
  const { data: done, error } = await admin.rpc('platform_transfers_maintenance');
  if (error) throw new Error(error.message);
  const result = { ...(done as Record<string, number>), avisos: 0 };

  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Lisbon', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
  if (hour < 9 || hour >= 20) return result;

  const { data, error: claimError } = await admin.rpc('platform_transfer_notices_claim');
  if (claimError) throw new Error(claimError.message);
  const claimed = data as {
    renewals: { store_id: string; paid_until: string; days: number }[];
    deadlines: Pick<Transfer, 'id' | 'store_id' | 'reference' | 'amount_cents' | 'expires_at'>[];
  };
  for (const r of claimed.renewals) {
    result.avisos += await notify(r.store_id, (store) => ({
      subject: `O plano de ${store} termina a ${formatDate(r.paid_until)}`, title: 'Está na altura de renovar',
      intro: `O ano pago do plano termina a ${formatDate(r.paid_until)}. Renove por transferência para a loja não fechar; os dias que faltam não se perdem.`,
      button: { text: 'Renovar o plano', href: planUrl(r.store_id) },
      idempotencyKey: `transfer-renewal-${r.store_id}-${r.paid_until.slice(0, 10)}-${r.days}`,
    }), null);
  }
  for (const t of claimed.deadlines) {
    result.avisos += await notify(t.store_id, () => ({
      subject: `Último dia para pagar ${t.reference}`, title: 'O pedido de pagamento está a terminar',
      intro: 'Se já transferiu, envie o comprovativo para o pedido não caducar.',
      html: paymentRows(t.reference, t.amount_cents, t.expires_at),
      button: { text: 'Enviar o comprovativo', href: planUrl(t.store_id) }, idempotencyKey: `transfer-deadline-${t.id}-${t.expires_at.slice(0, 10)}`,
    }), null);
  }
  return result;
}
