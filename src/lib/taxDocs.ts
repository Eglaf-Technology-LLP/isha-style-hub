// The customer's tax documents as the server sends them: the boutique's tax
// invoice (generate-invoice), its credit notes (credit_notes), and
// AllBoutiqs' own invoices and credit notes on its charges
// (platform_invoices, platform_credit_notes). Shared by the screens that
// show them and src/lib/taxDocsHtml.ts, which lays them out for a PDF.

export type Address = {
  address_line1?: string;
  address_line2?: string;
  city?: string;
  state?: string;
  pincode?: string;
} | null;

// ---------- the boutique's tax invoice (generate-invoice) ----------

export interface Invoice {
  invoice_number: string;
  issued_at: string;
  order_number: string | null;
  order_date: string | null;
  subtotal: number;
  shipping_cost: number;
  discount_code: string | null;
  discount_amount: number;
  taxable_value: number | null;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  tax_amount: number;
  total: number;
  supply_type: 'intra_state' | 'inter_state' | null;
  seller_name: string;
  seller_legal_name: string | null;
  seller_gstin: string | null;
  seller_address: Address;
  seller_state: string | null;
  seller_state_code?: string | null;
  seller_pan?: string | null;
  billing_name: string;
  billing_address: Address;
  billing_state: string | null;
  place_of_supply_code?: string | null;
  // Warehouse route: the goods go to the AllBoutiqs warehouse first.
  ship_to_name?: string | null;
  ship_to_address?: Address;
}

export interface InvoiceLine {
  line_no: number;
  description: string;
  variant_title?: string | null;
  hsn_code: string | null;
  size: string | null;
  color: string | null;
  quantity: number;
  unit_price: number;
  discount: number;
  taxable_value: number;
  gst_rate: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  total: number;
}

// E-way bills the goods travelled on under the invoice; leg and document_*
// from generate-invoice since 27 Nov 2026 (website 7ed0165).
export interface InvoiceEwayBill {
  ewb_number: string;
  ewb_date: string | null;
  leg?: string;
  document_type?: string;
  document_number?: string;
}

// The website's src/lib/ewayBill.ts: "1234 5678 9012", and which parcel.
export const formatEwbNumber = (n: string) =>
  n.replace(/(\d{4})(?=\d)/g, '$1 ');
const EWAY_LEG_LABELS: Record<string, string> = {
  boutique_to_customer: 'Boutique to customer',
  boutique_to_warehouse: 'Boutique to AllBoutiqs warehouse',
  warehouse_to_customer: 'AllBoutiqs warehouse to customer',
  warehouse_to_boutique: 'AllBoutiqs warehouse back to boutique',
  customer_to_warehouse: 'Customer return to AllBoutiqs warehouse',
  customer_to_boutique: 'Customer return to boutique',
};
export const ewayLegLabel = (leg: string) =>
  EWAY_LEG_LABELS[leg] ?? leg.replace(/_/g, ' ');

// "12 Main Road, Near Park\nDeesa - 385535" (the invoice's addresses).
export const addressLines = (a: Address) =>
  a
    ? [
        [a.address_line1, a.address_line2].filter(Boolean).join(', '),
        [a.city, a.pincode].filter(Boolean).join(' - '),
      ]
        .filter(Boolean)
        .join('\n')
    : '';

// ---------- the boutique's credit note (credit_notes) ----------

export interface CreditNoteLine {
  line_no: number;
  description: string;
  hsn_code: string | null;
  quantity: number;
  taxable_value: number;
  gst_rate: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  total: number;
}

export interface CreditNote {
  id: string;
  credit_note_number: string;
  issued_at: string;
  reason: string | null;
  order_id: string;
  invoice_number: string | null;
  invoice_date: string | null;
  seller_name: string;
  seller_legal_name: string | null;
  seller_gstin: string | null;
  seller_state_code: string | null;
  billing_name: string | null;
  billing_state: string | null;
  place_of_supply_code: string | null;
  supply_type: 'intra_state' | 'inter_state' | null;
  taxable_value: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  total: number;
  credit_note_lines: CreditNoteLine[];
}

export const CREDIT_NOTE_REASON: Record<string, string> = {
  cancelled: 'Order cancelled',
  return: 'Goods returned',
  undelivered: 'Not delivered',
};

// ---------- AllBoutiqs' own invoice and credit note ----------

// AllBoutiqs' own tax invoice to the customer (platform_invoices; website
// PlatformInvoiceView): for the Cash on Delivery fee (3% + GST) and any
// shipping charge that isn't the boutique's, issued with the boutique's
// goods invoice (generate-invoice's platform_invoice, migration
// 20261110150000); or for a customer's cancellation fee, a row with
// order_cancellation_id (migration 20261214140000). Amounts include GST.
export interface PlatformInvoice {
  invoice_number: string;
  issued_at: string;
  billing_name: string | null;
  billing_address: Address;
  billing_state: string | null;
  place_of_supply_code: string | null;
  supply_type: 'intra_state' | 'inter_state';
  sac_code: string;
  gst_rate: number;
  shipping_amount?: number | null;
  cod_amount?: number | null;
  cancellation_fee_amount?: number | null;
  taxable_value: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  total: number;
}

// AllBoutiqs' credit note on that invoice when the order part is cancelled:
// the COD fee was never collected, or the shipping charge went back with
// the refund (platform_credit_notes, migration 20261208200000).
export interface PlatformCreditNote extends PlatformInvoice {
  id: string;
  credit_note_number: string;
  invoice_date: string;
  order_id: string;
}

// The customer's address on AllBoutiqs' documents, one line each.
export const billingLines = (a: Address) =>
  a
    ? ([
        a.address_line1,
        a.address_line2,
        [a.city, a.state, a.pincode].filter(Boolean).join(', '),
      ].filter(Boolean) as string[])
    : [];

// A line per charge, the ones that are there.
export const platformLines = (
  x: PlatformInvoice,
  withFee: boolean,
): [string, number][] =>
  (
    [
      ['Shipping charges', Number(x.shipping_amount ?? 0)],
      ['Cash on Delivery fee', Number(x.cod_amount ?? 0)],
      ...(withFee
        ? ([
            [
              'Cancellation fee - order cancelled by you, refunded to your original payment',
              Number(x.cancellation_fee_amount ?? 0),
            ],
          ] as [string, number][])
        : []),
    ] as [string, number][]
  ).filter(([, amount]) => amount > 0);
