import 'server-only';
import { getIntegration, paymentsSandbox } from '../integrations';
import { featureLockedMessage, hasFeature } from '../plans';
import { adminClient } from '../supabase-server';

// Integração CTT Expresso (etiquetas A6 em PDF + seguimento automático).
// Em modo "test" (ou PAYMENTS_SANDBOX sem conta ligada), gera guia e etiqueta PDF de teste A6
// para validar o fluxo completo sem consumir objetos reais na conta CTT.

export type CttServiceCode = '19h' | '48h' | 'internacional';

export const CTT_SERVICES: Record<CttServiceCode, { label: string; productCode: string }> = {
  '19h': { label: 'CTT Expresso 24h (Para Amanhã 19h)', productCode: 'EMSF001.01' },
  '48h': { label: 'CTT Expresso 48h (Em 2 Dias)', productCode: 'EMSF056.01' },
  internacional: { label: 'CTT Expresso Internacional', productCode: 'EMSF015.01' },
};

export type TrackingEvent = { date: string; status: string; location?: string };

export type CttLabelResult =
  | { ok: true; shipmentId: string; trackingNumber: string; trackingUrl: string; sandbox: boolean }
  | { ok: false; error: string };

const LIVE_BASE = 'https://api.ctt.pt/shipping/v1';

export const cttTrackingUrl = (tracking: string) =>
  `https://appserver.ctt.pt/CustomerArea/PublicArea_Detail?ObjectCodeInput=${encodeURIComponent(tracking)}`;

export async function cttConfigured(storeId: string): Promise<{ ready: boolean; sandbox: boolean }> {
  if (!(await hasFeature(storeId, 'ctt'))) return { ready: false, sandbox: false };
  const it = await getIntegration(storeId, 'ctt');
  if (it) return { ready: true, sandbox: it.mode === 'test' };
  if (paymentsSandbox) return { ready: true, sandbox: true };
  return { ready: false, sandbox: false };
}

function parseCttCreds(it: NonNullable<Awaited<ReturnType<typeof getIntegration>>>) {
  const s = it.secrets;
  const clientId = it.config.account_id || s.client_id || s.customer_id || '';
  const authId = s.authentication_id || s.api_key || s.username || s.user || s.value || '';
  const secretKey = s.secret_key || s.password || '';
  const baseUrl = (s.endpoint || s.base_url || LIVE_BASE).replace(/\/$/, '');
  return { clientId, authId, secretKey, baseUrl };
}

export async function testCtt(storeId: string): Promise<{ ok?: string; error?: string }> {
  const it = await getIntegration(storeId, 'ctt');
  if (!it) return { error: 'Guarde primeiro as credenciais dos CTT.' };
  const { clientId, authId, secretKey, baseUrl } = parseCttCreds(it);
  if (!clientId || !authId) {
    return { error: 'Indique o Código de cliente CTT e as credenciais da API (authentication_id=... e secret_key=...).' };
  }
  if (it.mode === 'test') {
    return { ok: `Modo de teste CTT ativo (cliente ${clientId}). As etiquetas geradas são de ensaio.` };
  }
  try {
    const res = await fetch(`${baseUrl}/ping`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'X-CTT-Client-Id': clientId,
        Authorization: secretKey ? `Basic ${Buffer.from(`${authId}:${secretKey}`).toString('base64')}` : `Bearer ${authId}`,
      },
      cache: 'no-store',
    });
    if (res.status === 401 || res.status === 403) return { error: 'Os CTT recusaram as credenciais da API.' };
    return { ok: `Credenciais CTT validadas para o cliente ${clientId}.` };
  } catch (err) {
    return { error: `Não foi possível contactar a API dos CTT: ${(err as Error).message}` };
  }
}

// Gera um PDF A6 (105 × 148 mm = 298 × 420 pt) válido e sem dependências externas.
function buildLabelPdf(info: {
  sandbox: boolean; tracking: string; service: string; orderRef: string; weightG: number;
  senderName: string; senderAddr: string; senderZipCity: string;
  recipientName: string; recipientAddr: string; recipientZipCity: string; recipientCountry: string; recipientPhone: string;
}): string {
  const ascii = (s: string) => s
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/[()\\]/g, (c) => `\\${c}`);

  const lines: string[] = [
    'q 0.9 0.9 0.9 RG 1 w 12 12 274 396 re S Q',
    'q 0.08 0.11 0.22 rg 12 372 274 36 re f Q',
    `BT /F2 13 Tf 1 1 1 rg 22 386 Td (${ascii(info.sandbox ? 'CTT EXPRESSO [TESTE]' : 'CTT EXPRESSO')}) Tj ET`,
    `BT /F1 9 Tf 1 1 1 rg 205 387 Td (${ascii(info.orderRef)}) Tj ET`,
    `BT /F2 10 Tf 0 0 0 rg 22 352 Td (${ascii(info.service)}) Tj ET`,
    `BT /F1 9 Tf 0.3 0.3 0.3 rg 22 338 Td (Peso: ${Math.max(100, info.weightG)} g   Data: ${new Date().toISOString().slice(0, 10)}) Tj ET`,
    'q 0.85 0.85 0.85 RG 0.8 w 22 328 m 276 328 l S Q',
    'BT /F2 8 Tf 0.4 0.4 0.4 rg 22 314 Td (REMETENTE) Tj ET',
    `BT /F2 10 Tf 0 0 0 rg 22 300 Td (${ascii(info.senderName.slice(0, 42))}) Tj ET`,
    `BT /F1 9 Tf 0.2 0.2 0.2 rg 22 287 Td (${ascii(info.senderAddr.slice(0, 46))}) Tj ET`,
    `BT /F1 9 Tf 0.2 0.2 0.2 rg 22 275 Td (${ascii(info.senderZipCity.slice(0, 46))}) Tj ET`,
    'q 0.85 0.85 0.85 RG 0.8 w 22 262 m 276 262 l S Q',
    'BT /F2 8 Tf 0.4 0.4 0.4 rg 22 246 Td (DESTINATARIO) Tj ET',
    `BT /F2 12 Tf 0 0 0 rg 22 230 Td (${ascii(info.recipientName.slice(0, 36))}) Tj ET`,
    `BT /F1 10 Tf 0.1 0.1 0.1 rg 22 214 Td (${ascii(info.recipientAddr.slice(0, 42))}) Tj ET`,
    `BT /F2 12 Tf 0 0 0 rg 22 196 Td (${ascii(info.recipientZipCity.slice(0, 36))}) Tj ET`,
    `BT /F1 9 Tf 0.2 0.2 0.2 rg 22 180 Td (Pais: ${ascii(info.recipientCountry)}   Tel: ${ascii(info.recipientPhone || '-')}) Tj ET`,
    'q 0.85 0.85 0.85 RG 0.8 w 22 162 m 276 162 l S Q',
    'q 0 0 0 rg',
  ];
  // Código de barras visual determinístico a partir do tracking number
  for (let i = 0; i < 48; i++) {
    const code = info.tracking.charCodeAt(i % info.tracking.length) + i * 7;
    const w = (code % 3) + 1;
    const x = 34 + i * 4.8;
    lines.push(`${x.toFixed(1)} 78 ${w} 62 re f`);
  }
  lines.push('Q');
  lines.push(`BT /F2 13 Tf 0 0 0 rg 68 56 Td (${ascii(info.tracking)}) Tj ET`);
  if (info.sandbox) {
    lines.push('BT /F1 8 Tf 0.6 0.2 0.1 rg 52 28 Td (Etiqueta de demonstracao - sem valor postal) Tj ET');
  }

  const stream = lines.join('\n');
  const objects = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 298 420] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >> endobj',
    '4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj',
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >> endobj',
    `6 0 obj << /Length ${Buffer.byteLength(stream, 'utf8')} >>\nstream\n${stream}\nendstream\nendobj`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += `${obj}\n`;
  }
  const xrefPos = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
  return Buffer.from(pdf, 'utf8').toString('base64');
}

/** Cria a expedição nos CTT, guarda a etiqueta PDF privada e regista o envio na encomenda. */
export async function createCttLabel(
  storeId: string, orderId: string, serviceCode: CttServiceCode, weightGInput?: number,
): Promise<CttLabelResult> {
  const admin = adminClient();
  const { data: o } = await admin.from('orders')
    .select(`id, number, status, email, shipping_address, store_id,
      stores (id, name, legal_name, phone, email, address),
      order_items (quantity, product_variants (weight_g))`)
    .eq('id', orderId).eq('store_id', storeId).maybeSingle();
  if (!o) return { ok: false, error: 'Encomenda não encontrada.' };
  if (!['paid', 'processing'].includes(o.status)) {
    return { ok: false, error: 'Só é possível gerar etiqueta para encomendas pagas ou em preparação.' };
  }

  if (!(await hasFeature(storeId, 'ctt'))) return { ok: false, error: await featureLockedMessage('ctt') };
  const it = await getIntegration(storeId, 'ctt');
  if (!it && !paymentsSandbox) {
    return { ok: false, error: 'Ligue primeiro a conta CTT em Definições → Ligações → Envios.' };
  }
  const isSandbox = !it || it.mode === 'test';
  const svc = CTT_SERVICES[serviceCode] ?? CTT_SERVICES['19h'];
  const calcWeight = (o.order_items as unknown as {
    quantity: number; product_variants?: { weight_g: number } | { weight_g: number }[] | null;
  }[]).reduce((sum, i) => {
    const pv = Array.isArray(i.product_variants) ? i.product_variants[0] : i.product_variants;
    return sum + i.quantity * (pv?.weight_g ?? 250);
  }, 0);
  const weightG = Math.max(50, Math.floor(weightGInput && weightGInput > 0 ? weightGInput : calcWeight || 500));

  const store = o.stores as unknown as {
    name: string; legal_name: string | null; phone: string | null; email: string | null; address: Record<string, string>;
  };
  const dest = (o.shipping_address ?? {}) as Record<string, string>;
  const senderAddr = store.address ?? {};
  const orderRef = `#${String(o.number).padStart(5, '0')}`;

  let tracking = '';
  let pdfB64 = '';

  if (isSandbox) {
    const digits = String(Math.floor(100000000 + Math.random() * 899999999));
    tracking = `CT${digits}PT`;
    pdfB64 = buildLabelPdf({
      sandbox: true, tracking, service: svc.label, orderRef, weightG,
      senderName: store.legal_name || store.name,
      senderAddr: senderAddr.line1 || 'Morada da loja',
      senderZipCity: [senderAddr.postal_code, senderAddr.city].filter(Boolean).join(' ') || '1000-001 Lisboa',
      recipientName: dest.name || o.email,
      recipientAddr: [dest.line1, dest.line2].filter(Boolean).join(', '),
      recipientZipCity: [dest.postal_code, dest.city].filter(Boolean).join(' '),
      recipientCountry: dest.country || 'PT',
      recipientPhone: dest.phone || '',
    });
  } else {
    const { clientId, authId, secretKey, baseUrl } = parseCttCreds(it!);
    if (!clientId || !authId) return { ok: false, error: 'Credenciais CTT incompletas em Definições → Ligações.' };
    try {
      const res = await fetch(`${baseUrl}/shipments`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-CTT-Client-Id': clientId,
          Authorization: secretKey ? `Basic ${Buffer.from(`${authId}:${secretKey}`).toString('base64')}` : `Bearer ${authId}`,
        },
        cache: 'no-store',
        body: JSON.stringify({
          ClientId: clientId,
          ProductCode: svc.productCode,
          Reference: orderRef,
          WeightGrams: weightG,
          Volumes: 1,
          LabelFormat: 'PDF_A6',
          Sender: {
            Name: store.legal_name || store.name,
            Address: senderAddr.line1 || '',
            PostalCode: senderAddr.postal_code || '',
            City: senderAddr.city || '',
            Country: senderAddr.country || 'PT',
            Phone: store.phone || '',
            Email: store.email || '',
          },
          Recipient: {
            Name: dest.name || o.email,
            Address: [dest.line1, dest.line2].filter(Boolean).join(', '),
            PostalCode: dest.postal_code || '',
            City: dest.city || '',
            Country: dest.country || 'PT',
            Phone: dest.phone || '',
            Email: o.email,
          },
        }),
      });
      const body = await res.json().catch(() => ({})) as {
        TrackingNumber?: string; trackingNumber?: string;
        LabelPdfBase64?: string; labelPdf?: string;
        DocumentsList?: { File?: string }[];
        Message?: string; error?: string;
      };
      tracking = (body.TrackingNumber ?? body.trackingNumber ?? '').trim().toUpperCase();
      if (!res.ok || !tracking) {
        return { ok: false, error: `CTT Expresso recusou a etiqueta: ${body.Message ?? body.error ?? `HTTP ${res.status}`}.` };
      }
      pdfB64 = body.LabelPdfBase64 ?? body.labelPdf ?? body.DocumentsList?.[0]?.File ?? buildLabelPdf({
        sandbox: false, tracking, service: svc.label, orderRef, weightG,
        senderName: store.legal_name || store.name,
        senderAddr: senderAddr.line1 || '',
        senderZipCity: [senderAddr.postal_code, senderAddr.city].filter(Boolean).join(' '),
        recipientName: dest.name || o.email,
        recipientAddr: [dest.line1, dest.line2].filter(Boolean).join(', '),
        recipientZipCity: [dest.postal_code, dest.city].filter(Boolean).join(' '),
        recipientCountry: dest.country || 'PT',
        recipientPhone: dest.phone || '',
      });
    } catch (err) {
      return { ok: false, error: `Erro ao comunicar com os CTT: ${(err as Error).message}` };
    }
  }

  const trackingUrl = cttTrackingUrl(tracking);
  const now = new Date().toISOString();
  const initialEvents: TrackingEvent[] = [{ date: now, status: 'Guia de transporte criada' }];

  const { data: shipment, error: sErr } = await admin.from('shipments').insert({
    store_id: storeId, order_id: orderId, carrier: 'ctt', service: svc.label,
    tracking_number: tracking, tracking_url: trackingUrl, weight_g: weightG,
    status: 'in_transit', shipped_at: now, tracking_events: initialEvents, last_checked_at: now,
  }).select('id').single();
  if (sErr || !shipment) return { ok: false, error: 'Não foi possível gravar o envio.' };

  await admin.rpc('shipment_save_label', {
    p_shipment_id: shipment.id, p_store_id: storeId, p_data_b64: pdfB64, p_content_type: 'application/pdf',
  });

  if (o.status === 'paid') await admin.from('orders').update({ status: 'processing' }).eq('id', orderId);
  await admin.from('orders').update({ status: 'shipped' }).eq('id', orderId);

  return { ok: true, shipmentId: shipment.id, trackingNumber: tracking, trackingUrl, sandbox: isSandbox };
}

/** Atualiza o estado de um envio CTT (chamado pelo painel ou pelo agendamento periódico). */
export async function syncCttShipment(shipmentId: string): Promise<{ ok: boolean; status?: string; error?: string }> {
  const admin = adminClient();
  const { data: s } = await admin.from('shipments')
    .select('id, store_id, order_id, carrier, tracking_number, status, tracking_events')
    .eq('id', shipmentId).is('deleted_at', null).maybeSingle();
  if (!s || s.carrier !== 'ctt' || !s.tracking_number) return { ok: false, error: 'Envio CTT inválido.' };
  if (s.status === 'delivered') return { ok: true, status: 'delivered' };

  const it = await getIntegration(s.store_id, 'ctt');
  const now = new Date().toISOString();

  if (!it || it.mode === 'test') {
    const events = [
      ...((s.tracking_events as TrackingEvent[]) ?? []),
      { date: now, status: 'Em distribuição (simulação CTT)' },
    ].slice(-10);
    await admin.from('shipments').update({ tracking_events: events, last_checked_at: now }).eq('id', s.id);
    return { ok: true, status: s.status };
  }

  const { clientId, authId, secretKey, baseUrl } = parseCttCreds(it);
  try {
    const res = await fetch(`${baseUrl}/tracking/${encodeURIComponent(s.tracking_number)}`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'X-CTT-Client-Id': clientId,
        Authorization: secretKey ? `Basic ${Buffer.from(`${authId}:${secretKey}`).toString('base64')}` : `Bearer ${authId}`,
      },
      cache: 'no-store',
    });
    if (!res.ok) {
      await admin.from('shipments').update({ last_checked_at: now }).eq('id', s.id);
      return { ok: false, error: `CTT devolveram HTTP ${res.status}.` };
    }
    const body = await res.json().catch(() => ({})) as {
      Status?: string; status?: string; DeliveredAt?: string;
      Events?: { Date?: string; Description?: string; Location?: string }[];
    };
    const rawStatus = (body.Status ?? body.status ?? '').toUpperCase();
    const delivered = ['DELIVERED', 'ENT', 'ENTREGUE', 'EMI'].includes(rawStatus);
    const returned = ['RETURNED', 'DEV', 'DEVOLVIDO'].includes(rawStatus);
    const events: TrackingEvent[] = (body.Events ?? []).map((e) => ({
      date: e.Date ?? now, status: e.Description ?? rawStatus, ...(e.Location ? { location: e.Location } : {}),
    }));

    const nextStatus = delivered ? 'delivered' : returned ? 'returned' : 'in_transit';
    await admin.from('shipments').update({
      status: nextStatus,
      ...(delivered ? { delivered_at: body.DeliveredAt ?? now } : {}),
      ...(events.length ? { tracking_events: events } : {}),
      last_checked_at: now,
    }).eq('id', s.id);

    if (delivered) {
      const { data: ord } = await admin.from('orders').select('status').eq('id', s.order_id).maybeSingle();
      if (ord?.status === 'shipped') {
        await admin.from('orders').update({ status: 'delivered' }).eq('id', s.order_id);
      }
    }
    return { ok: true, status: nextStatus };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}

/** Tarefa periódica: atualiza envios CTT em trânsito verificados há mais de 30 min. */
export async function runCttTrackingSync(): Promise<number> {
  const cutoff = new Date(Date.now() - 30 * 60_000).toISOString();
  const { data } = await adminClient().from('shipments')
    .select('id, store_id')
    .eq('carrier', 'ctt')
    .in('status', ['label_created', 'in_transit'])
    .is('deleted_at', null)
    .not('tracking_number', 'is', null)
    .or(`last_checked_at.is.null,last_checked_at.lt.${cutoff}`)
    .limit(40);
  if (!data?.length) return 0;

  let checked = 0;
  for (const row of data) {
    // No agendamento automático só consulta lojas com conta CTT real ligada.
    const it = await getIntegration(row.store_id, 'ctt');
    if (!it || it.mode === 'test') continue;
    const r = await syncCttShipment(row.id);
    if (r.ok) checked++;
  }
  return checked;
}
