import 'server-only';
import { createHash } from 'node:crypto';
import { InvoicingError, money, type InvoicingProvider } from './types';

// Moloni API v1 (https://www.moloni.pt/dev/): token por "password grant" (1 h), pedidos POST
// form-encoded com ?access_token=. A fatura-recibo exige artigos existentes no Moloni:
// procuramos pela referência (SKU) e criamos os que faltam.

type Creds = { client_id: string; client_secret: string; username: string; password: string };
const API = 'https://api.moloni.pt/v1';
const tokens = new Map<string, { token: string; exp: number }>();

// PHP-style: products[0][taxes][0][tax_id]=1
function form(obj: Record<string, unknown>, prefix = '', out = new URLSearchParams()): URLSearchParams {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object') form(v as Record<string, unknown>, key, out);
    else out.append(key, String(v));
  }
  return out;
}

export function moloni(creds: Partial<Creds>, companyIdConfig?: string): InvoicingProvider {
  const missing = (['client_id', 'client_secret', 'username', 'password'] as const).filter((k) => !creds[k]);
  if (missing.length) throw new InvoicingError(`Faltam credenciais do Moloni: ${missing.join(', ')}.`);
  const c = creds as Creds;

  async function token(): Promise<string> {
    const key = `${c.client_id}:${c.username}`;
    const cached = tokens.get(key);
    if (cached && cached.exp > Date.now()) return cached.token;
    const qs = new URLSearchParams({ grant_type: 'password', ...c });
    const res = await fetch(`${API}/grant/?${qs}`, { cache: 'no-store' });
    const data = await res.json().catch(() => ({}));
    if (!data.access_token) throw new InvoicingError('O Moloni recusou as credenciais (client_id, client_secret, utilizador ou palavra-passe).');
    tokens.set(key, { token: data.access_token, exp: Date.now() + (Number(data.expires_in ?? 3600) - 120) * 1000 });
    return data.access_token;
  }

  async function call<T>(endpoint: string, params: Record<string, unknown> = {}): Promise<T> {
    const res = await fetch(`${API}/${endpoint}/?access_token=${await token()}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form(params),
      cache: 'no-store',
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || data === null || (data && !Array.isArray(data) && 'error' in data)) {
      throw new InvoicingError(`Moloni ${endpoint}: ${JSON.stringify(data ?? res.status).slice(0, 300)}`);
    }
    return data as T;
  }

  // Inserções devolvem { valid: 1, ...id } ou uma lista de erros de validação.
  async function insert(endpoint: string, params: Record<string, unknown>): Promise<Record<string, number>> {
    const data = await call<Record<string, number> | { code?: string; description?: string }[]>(endpoint, params);
    if (Array.isArray(data) || data.valid !== 1) {
      const detail = Array.isArray(data) ? data.map((e) => e.description ?? e.code).join('; ') : JSON.stringify(data);
      throw new InvoicingError(`Moloni recusou ${endpoint}: ${detail.slice(0, 300)}`);
    }
    return data;
  }

  async function companyId(): Promise<number> {
    if (companyIdConfig && /^\d+$/.test(companyIdConfig)) return Number(companyIdConfig);
    const companies = await call<{ company_id: number }[]>('companies/getAll');
    if (!companies.length) throw new InvoicingError('A conta Moloni não tem empresas.');
    return companies[0].company_id;
  }

  return {
    async issue(input, existingId, onCreated) {
      const company_id = await companyId();
      const numberOf = async (document_id: number) => {
        const doc = await call<{ number?: number; document_set_name?: string }>('documents/getOne', { company_id, document_id });
        return `FR ${doc.document_set_name ?? ''}/${doc.number ?? document_id}`;
      };
      // No Moloni a fatura-recibo é inserida já fechada (status 1): se existe, está emitida.
      if (existingId) return { externalId: existingId, number: await numberOf(Number(existingId)) };

      const [sets, taxes, methods, units, categories, countries, maturities] = await Promise.all([
        call<{ document_set_id: number; active_by_default?: number }[]>('documentSets/getAll', { company_id }),
        call<{ tax_id: number; value: number | string; fiscal_zone: string }[]>('taxes/getAll', { company_id }),
        call<{ payment_method_id: number; name: string }[]>('paymentMethods/getAll', { company_id }),
        call<{ unit_id: number }[]>('measurementUnits/getAll', { company_id }),
        call<{ category_id: number; name: string }[]>('productCategories/getAll', { company_id, parent_id: 0 }),
        call<{ country_id: number; iso_3166_1: string }[]>('countries/getAll'),
        call<{ maturity_date_id: number; days: number | string }[]>('maturityDates/getAll', { company_id }),
      ]);
      const set = sets.find((s) => Number(s.active_by_default) === 1) ?? sets[0];
      if (!set) throw new InvoicingError('Crie uma série de documentos no Moloni.');
      if (!units[0]) throw new InvoicingError('Crie uma unidade de medida no Moloni (ex.: Unidade).');
      if (!maturities[0]) throw new InvoicingError('Crie um prazo de vencimento no Moloni (ex.: Pronto pagamento).');

      const tax = (rate: number) => {
        const t = taxes.find((x) => Number(x.value) === rate && x.fiscal_zone === input.taxZone);
        if (!t) throw new InvoicingError(`Falta a taxa de IVA de ${rate}% (${input.taxZone}) no Moloni. Crie-a em Definições → Impostos.`);
        return [{ tax_id: t.tax_id, value: rate, order: 0, cumulative: 0 }];
      };

      // Método de pagamento (criado se não existir).
      const norm = (s: string) => s.normalize('NFD').replace(/[^a-z0-9]/gi, '').toLowerCase();
      let payment_method_id = methods.find((x) => norm(x.name) === norm(input.paymentLabel))?.payment_method_id;
      if (!payment_method_id) payment_method_id = (await insert('paymentMethods/insert', { company_id, name: input.paymentLabel })).payment_method_id;

      // Cliente: por NIF; sem NIF, consumidor final (999999990) com número fixo por e-mail.
      const cu = input.customer;
      const vat = cu.nif ?? '999999990';
      const number = cu.nif ?? `LO${createHash('sha1').update(input.email).digest('hex').slice(0, 10).toUpperCase()}`;
      const found = cu.nif
        ? await call<{ customer_id: number }[]>('customers/getByVat', { company_id, vat })
        : await call<{ customer_id: number }[]>('customers/getByNumber', { company_id, number });
      const customer_id = found[0]?.customer_id ?? (await insert('customers/insert', {
        company_id, vat, number, name: cu.name, email: input.email, language_id: 1,
        address: cu.address, zip_code: cu.postalCode, city: cu.city,
        country_id: countries.find((x) => x.iso_3166_1?.toUpperCase() === cu.country)?.country_id ?? 1,
        maturity_date_id: (maturities.find((x) => Number(x.days) === 0) ?? maturities[0]).maturity_date_id,
        payment_method_id, payment_day: 0, discount: 0, credit_limit: 0,
      })).customer_id;

      // Artigos: pela referência (SKU); os novos ficam na categoria "Loja online", sem gestão de stock.
      let category_id = categories.find((x) => x.name === 'Loja online')?.category_id;
      const products = [];
      for (const [i, l] of input.lines.entries()) {
        const taxesOrExempt = l.ratePct > 0 ? { taxes: tax(l.ratePct) } : { exemption_reason: input.exemption ?? 'M05' };
        const reference = l.reference.slice(0, 30);
        let product_id = (await call<{ product_id: number }[]>('products/getByReference', { company_id, reference, exact: 1 }))[0]?.product_id;
        if (!product_id) {
          category_id ??= (await insert('productCategories/insert', { company_id, parent_id: 0, name: 'Loja online' })).category_id;
          product_id = (await insert('products/insert', {
            company_id, category_id, type: l.service ? 2 : 1, name: l.name, reference, price: money(l.unitNet),
            unit_id: units[0].unit_id, has_stock: 0, ...taxesOrExempt,
          })).product_id;
        }
        products.push({
          product_id, name: l.name, qty: l.quantity, price: money(l.unitNet), discount: money(l.discountPct, 4), order: i,
          ...taxesOrExempt,
        });
      }

      const doc = await insert('invoiceReceipts/insert', {
        company_id, date: input.date, expiration_date: input.date, document_set_id: set.document_set_id,
        customer_id, your_reference: input.reference, products,
        payments: [{ payment_method_id, date: input.date, value: input.totalCents / 100 }],
        notes: `Encomenda ${input.reference}`,
        status: 1,
      });
      const id = String(doc.document_id);
      await onCreated(id);
      return { externalId: id, number: await numberOf(doc.document_id) };
    },

    async issueCreditNote(input, existingId, onCreated) {
      const company_id = await companyId();
      const numberOf = async (document_id: number) => {
        const doc = await call<{ number?: number; document_set_name?: string }>('documents/getOne', { company_id, document_id });
        return `NC ${doc.document_set_name ?? ''}/${doc.number ?? document_id}`;
      };
      if (existingId) return { externalId: existingId, number: await numberOf(Number(existingId)) };

      const [sets, taxes, units, categories, countries, maturities, origDoc] = await Promise.all([
        call<{ document_set_id: number; active_by_default?: number }[]>('documentSets/getAll', { company_id }),
        call<{ tax_id: number; value: number | string; fiscal_zone: string }[]>('taxes/getAll', { company_id }),
        call<{ unit_id: number }[]>('measurementUnits/getAll', { company_id }),
        call<{ category_id: number; name: string }[]>('productCategories/getAll', { company_id, parent_id: 0 }),
        call<{ country_id: number; iso_3166_1: string }[]>('countries/getAll'),
        call<{ maturity_date_id: number; days: number | string }[]>('maturityDates/getAll', { company_id }),
        call<{ customer_id?: number }>('documents/getOne', { company_id, document_id: Number(input.originalExternalId) }).catch(() => ({ customer_id: undefined })),
      ]);
      const set = sets.find((s) => Number(s.active_by_default) === 1) ?? sets[0];
      if (!set || !units[0] || !maturities[0]) throw new InvoicingError('Série, unidade ou vencimento em falta no Moloni.');

      const tax = (rate: number) => {
        const t = taxes.find((x) => Number(x.value) === rate && x.fiscal_zone === input.taxZone);
        if (!t) throw new InvoicingError(`Falta a taxa de IVA de ${rate}% (${input.taxZone}) no Moloni.`);
        return [{ tax_id: t.tax_id, value: rate, order: 0, cumulative: 0 }];
      };

      let customer_id = origDoc.customer_id;
      if (!customer_id) {
        const cu = input.customer;
        const vat = cu.nif ?? '999999990';
        const number = cu.nif ?? `LO${createHash('sha1').update(input.email).digest('hex').slice(0, 10).toUpperCase()}`;
        const found = cu.nif
          ? await call<{ customer_id: number }[]>('customers/getByVat', { company_id, vat })
          : await call<{ customer_id: number }[]>('customers/getByNumber', { company_id, number });
        customer_id = found[0]?.customer_id ?? (await insert('customers/insert', {
          company_id, vat, number, name: cu.name, email: input.email, language_id: 1,
          address: cu.address, zip_code: cu.postalCode, city: cu.city,
          country_id: countries.find((x) => x.iso_3166_1?.toUpperCase() === cu.country)?.country_id ?? 1,
          maturity_date_id: maturities[0].maturity_date_id, payment_day: 0, discount: 0, credit_limit: 0,
        })).customer_id;
      }

      let category_id = categories.find((x) => x.name === 'Loja online')?.category_id;
      const products = [];
      for (const [i, l] of input.lines.entries()) {
        const taxesOrExempt = l.ratePct > 0 ? { taxes: tax(l.ratePct) } : { exemption_reason: input.exemption ?? 'M05' };
        const reference = l.reference.slice(0, 30);
        let product_id = (await call<{ product_id: number }[]>('products/getByReference', { company_id, reference, exact: 1 }))[0]?.product_id;
        if (!product_id) {
          category_id ??= (await insert('productCategories/insert', { company_id, parent_id: 0, name: 'Loja online' })).category_id;
          product_id = (await insert('products/insert', {
            company_id, category_id, type: l.service ? 2 : 1, name: l.name, reference, price: money(l.unitNet),
            unit_id: units[0].unit_id, has_stock: 0, ...taxesOrExempt,
          })).product_id;
        }
        products.push({
          product_id, name: l.name, qty: l.quantity, price: money(l.unitNet), discount: money(l.discountPct, 4), order: i,
          ...taxesOrExempt,
        });
      }

      const doc = await insert('creditNotes/insert', {
        company_id, date: input.date, document_set_id: set.document_set_id,
        customer_id, your_reference: input.reference, products,
        associated_documents: [{ associated_id: Number(input.originalExternalId), value: input.totalCents / 100 }],
        notes: `${input.reason} · Ref. ${input.originalNumber ?? input.reference}`,
        status: 1,
      });
      const id = String(doc.document_id);
      await onCreated(id);
      return { externalId: id, number: await numberOf(doc.document_id) };
    },

    async pdfUrl(externalId) {
      const company_id = await companyId();
      const data = await call<{ url?: string }>('documents/getPDFLink', { company_id, document_id: Number(externalId) });
      if (!data.url) throw new InvoicingError('O Moloni não devolveu o PDF da fatura.');
      return data.url;
    },

    async test() {
      const companies = await call<{ company_id: number; name: string }[]>('companies/getAll');
      const chosen = companyIdConfig ? companies.find((x) => String(x.company_id) === companyIdConfig) : companies[0];
      if (!chosen) throw new InvoicingError(`A empresa ${companyIdConfig} não existe nesta conta Moloni.`);
      return `Ligado à empresa ${chosen.name} (Company ID ${chosen.company_id}).`;
    },
  };
}
