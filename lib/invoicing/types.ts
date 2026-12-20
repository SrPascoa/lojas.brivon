// Contrato comum dos programas de faturação certificados (Moloni, InvoiceXpress).
// A fatura e as notas de crédito são emitidas na conta da própria empresa.

export type InvoiceLine = {
  reference: string;          // SKU (ou PORTES)
  name: string;
  quantity: number;
  unitNet: number;            // preço unitário sem IVA, em euros (com casas decimais extra)
  discountPct: number;        // desconto da linha em %
  ratePct: number;            // taxa de IVA em % (0 na exportação)
  service?: boolean;          // portes = serviço
};

export type InvoiceInput = {
  orderId: string;
  reference: string;          // número da encomenda, ex.: #00012
  date: string;               // AAAA-MM-DD (hoje, Lisboa)
  email: string;
  customer: { name: string; nif: string | null; address: string; postalCode: string; city: string; country: string };
  taxZone: string;            // PT, PT-AC, PT-MA ou país (OSS / exportação)
  exemption: string | null;   // código AT do motivo de isenção (ex.: M05 exportação)
  lines: InvoiceLine[];
  totalCents: number;
  paymentLabel: string;       // MB WAY, Multibanco, Cartão…
};

export type CreditNoteInput = InvoiceInput & {
  refundId: string;
  originalExternalId: string;
  originalNumber: string | null;
  reason: string;
};

export type IssueResult = { externalId: string; number: string };

export interface InvoicingProvider {
  /** Emite (ou conclui, se `existingId` já existe) a fatura-recibo. */
  issue(input: InvoiceInput, existingId: string | null, onCreated: (id: string) => Promise<void>): Promise<IssueResult>;
  /** Emite nota de crédito associada à fatura-recibo original. */
  issueCreditNote(input: CreditNoteInput, existingId: string | null, onCreated: (id: string) => Promise<void>): Promise<IssueResult>;
  pdfUrl(externalId: string): Promise<string>;
  /** Confirma as credenciais; devolve uma descrição curta da conta. */
  test(): Promise<string>;
}

export class InvoicingError extends Error {}

export const money = (n: number, decimals = 6) => Number(n.toFixed(decimals));
