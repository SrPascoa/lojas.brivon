import 'server-only';

// API ifthenpay (referência: SDK oficial ifthenpay/ifthenpay-sdk-php).
//   MB WAY:      POST /spg/payment/mbway        { mbWayKey, orderId, amount, mobileNumber, email, description }
//                → { Status: '000' (pedido enviado), RequestId, ... }
//   Estado:      GET  /spg/payment/mbway/status?mbWayKey=&requestId=  → Status '000' pago | '123' pendente | '020' recusado | '101' expirado | '122' recusado
//   Multibanco:  POST /multibanco/reference/init { mbKey, orderId, amount, description, expiryDays }
//                → { Status: '0', Entity, Reference, RequestId, ExpiryDate, ... }
//   Callback:    GET  <nosso URL>?oid=[ID]&tid=[REQUEST_ID]&val=[AMOUNT]&apk=[ANTI_PHISHING_KEY]&ref=[REFERENCE]

const API = 'https://api.ifthenpay.com';
const amount = (cents: number) => (cents / 100).toFixed(2);

async function call(path: string, init: RequestInit): Promise<Record<string, string>> {
  const res = await fetch(`${API}${path}`, { ...init, headers: { 'Content-Type': 'application/json', ...init.headers }, cache: 'no-store' });
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`ifthenpay respondeu ${res.status}: ${text.slice(0, 200)}`);
  }
}

export async function mbwayInit(opts: {
  key: string; orderId: string; amountCents: number; phone: string; email: string; description: string;
}): Promise<{ requestId: string }> {
  const r = await call('/spg/payment/mbway', {
    method: 'POST',
    body: JSON.stringify({
      mbWayKey: opts.key, orderId: opts.orderId.slice(0, 15), amount: amount(opts.amountCents),
      mobileNumber: `351#${opts.phone.slice(-9)}`, email: opts.email, description: opts.description.slice(0, 100),
    }),
  });
  if (r.Status !== '000' || !r.RequestId) {
    throw new Error(r.Message || 'O pedido MB WAY foi recusado. Confirme o número e se o MB WAY está ativo.');
  }
  return { requestId: r.RequestId };
}

export type MbwayStatus = 'paid' | 'pending' | 'rejected' | 'expired' | 'unknown';
export async function mbwayStatus(key: string, requestId: string): Promise<MbwayStatus> {
  const r = await call(`/spg/payment/mbway/status?${new URLSearchParams({ mbWayKey: key, requestId })}`, { method: 'GET' });
  switch (r.Status) {
    case '000': return 'paid';
    case '123': return 'pending';
    case '020': case '122': return 'rejected';
    case '101': return 'expired';
    default: return 'unknown';
  }
}

export async function multibancoInit(opts: {
  key: string; orderId: string; amountCents: number; description: string; expiryDays: number;
}): Promise<{ entity: string; reference: string; requestId: string; expiryDate?: string }> {
  const r = await call('/multibanco/reference/init', {
    method: 'POST',
    body: JSON.stringify({
      mbKey: opts.key, orderId: opts.orderId.slice(0, 25), amount: amount(opts.amountCents),
      description: opts.description.slice(0, 200), expiryDays: opts.expiryDays,
    }),
  });
  if (String(r.Status) !== '0' || !r.Reference) {
    throw new Error(r.Message || 'Não foi possível gerar a referência Multibanco.');
  }
  return { entity: String(r.Entity), reference: String(r.Reference), requestId: String(r.RequestId), expiryDate: r.ExpiryDate };
}
