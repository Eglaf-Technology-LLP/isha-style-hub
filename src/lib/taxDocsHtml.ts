import { COMPANY } from '@/content/company';
import { formatDateInWords, formatDateTimeInWords } from '@/lib/dates';
import { formatINR, formatMoney } from '@/lib/format';
import { invoiceLineDescription, invoiceLineName } from '@/lib/invoiceLine';
import { itemOptionsLabel } from '@/lib/itemOptions';
import { amountInWords, orderNumber, type Refund } from '@/lib/orders';
import {
  addressLines,
  billingLines,
  CREDIT_NOTE_REASON,
  type CreditNote,
  ewayLegLabel,
  formatEwbNumber,
  type Invoice,
  type InvoiceEwayBill,
  type InvoiceLine,
  platformLines,
  type PlatformCreditNote,
  type PlatformInvoice,
} from '@/lib/taxDocs';

// The customer's tax documents as an A4 page each, for a PDF the phone can
// print or keep (src/lib/pdf.ts). The same layout and wording as the
// website's printed ones (InvoiceDownloadButton, CreditNoteButton,
// PlatformInvoiceView, RefundReceiptDialog), in black on white.

const esc = (v: unknown) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    c =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[
        c
      ] as string),
  );
const lines = (text: string) => esc(text).replace(/\n/g, '<br/>');
const money = formatMoney;
const p = (html: string, cls = '') =>
  `<p${cls ? ` class="${cls}"` : ''}>${html}</p>`;
const label = (text: string) => `<span class="muted">${esc(text)}</span>`;
const sum = (name: string, value: string, cls = '') =>
  `<div class="sum ${cls}"><span>${esc(name)}</span><span>${esc(
    value,
  )}</span></div>`;

const CSS = `
@page { size: A4; margin: 12mm; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: #fff; color: #111; }
body { font-family: -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif; font-size: 9pt; line-height: 1.4; }
p { margin: 0 0 2px; }
.doc + .doc { break-before: page; page-break-before: always; }
.muted { color: #555; }
.mono { font-family: "Courier New", monospace; }
.b { font-weight: 700; }
/* AllBoutiqs and the seller's name the same size (Consumer Protection
   (E-Commerce) Rule 4(14); website b4fceff). */
.brand, .name { font-size: 12pt; font-weight: 700; }
.title { font-size: 14pt; font-weight: 700; letter-spacing: 0.5px; }
.cod { display: inline-block; margin-top: 6px; border: 2px solid #111; padding: 3px 8px; font-size: 10pt; font-weight: 700; letter-spacing: 0.5px; white-space: nowrap; }
.head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; border-bottom: 2px solid #111; padding-bottom: 8px; margin-bottom: 10px; }
.right { text-align: right; }
.cols { display: flex; flex-wrap: wrap; gap: 10px 16px; margin-bottom: 10px; }
.col { flex: 1 1 45%; min-width: 45%; }
.eyebrow { font-size: 7pt; text-transform: uppercase; letter-spacing: 1px; color: #555; margin-bottom: 3px; }
table { width: 100%; border-collapse: collapse; font-size: 8pt; margin-bottom: 10px; }
th { text-align: left; border-top: 1px solid #111; border-bottom: 1px solid #111; padding: 4px 6px 4px 0; vertical-align: bottom; }
td { border-bottom: 1px solid #ccc; padding: 4px 6px 4px 0; vertical-align: top; }
th.r, td.r { text-align: right; }
td.nw { white-space: nowrap; }
tr { page-break-inside: avoid; }
.totals { display: flex; justify-content: space-between; gap: 16px; margin-bottom: 10px; page-break-inside: avoid; }
.words { max-width: 55%; }
.box { min-width: 210px; }
.sum { display: flex; justify-content: space-between; gap: 12px; margin-bottom: 2px; }
.sum span:first-child { color: #555; }
.sum.total { border-top: 1px solid #111; padding-top: 3px; font-size: 10pt; font-weight: 700; }
.sum.total span:first-child { color: #111; }
.foot { border-top: 1px solid #ccc; padding-top: 8px; font-size: 8pt; page-break-inside: avoid; }
.receipt { max-width: 420px; margin: 0 auto; font-size: 10pt; }
.receipt .top { text-align: center; border-bottom: 1px solid #ccc; padding-bottom: 8px; margin-bottom: 8px; }
.receipt .brandSerif { font-family: Georgia, "Times New Roman", serif; font-size: 16pt; font-weight: 600; }
.grid { display: flex; flex-wrap: wrap; row-gap: 8px; }
.grid > div { width: 50%; padding-right: 8px; }
.small { font-size: 8pt; color: #555; }
.rule { border-top: 1px solid #ccc; padding-top: 8px; margin-top: 8px; }
.amount { font-size: 14pt; font-weight: 700; }
.receipt .sum span:first-child { color: #111; }
`;

// A whole HTML page: each document on its own A4 page.
export function pdfHtml(title: string, docs: string[]): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/><title>${esc(
    title,
  )}</title><style>${CSS}</style></head><body>${docs
    .map(d => `<div class="doc">${d}</div>`)
    .join('')}</body></html>`;
}

// ---------- the boutique's tax invoice ----------

export function invoiceHtml({
  invoice,
  items,
  ewayBills,
  paymentMode,
  cashOnDelivery,
}: {
  invoice: Invoice;
  items: InvoiceLine[];
  ewayBills: InvoiceEwayBill[];
  paymentMode: string | null;
  cashOnDelivery: boolean;
}): string {
  const intra = invoice.supply_type !== 'inter_state';
  const placeCode = invoice.place_of_supply_code
    ? ` (${invoice.place_of_supply_code})`
    : '';
  const ewb = ewayBills
    .map(b =>
      p(
        `${label('E-way bill: ')}<span class="mono">${esc(
          formatEwbNumber(b.ewb_number),
        )}</span>${
          b.ewb_date ? ` · ${esc(formatDateInWords(b.ewb_date))}` : ''
        }${
          ewayBills.length > 1 && b.leg
            ? ` <span class="muted">· ${esc(ewayLegLabel(b.leg))}</span>`
            : ''
        }${
          b.document_type === 'delivery_challan' && b.document_number
            ? ` <span class="muted">· on challan ${esc(
                b.document_number,
              )}</span>`
            : ''
        }`,
      ),
    )
    .join('');
  const rows = items
    .map(l => {
      const options = itemOptionsLabel(l);
      const tax = intra
        ? `<td class="r nw">${Number(l.gst_rate) / 2}% · ${esc(
            money(l.cgst_amount),
          )}</td><td class="r nw">${Number(l.gst_rate) / 2}% · ${esc(
            money(l.sgst_amount),
          )}</td>`
        : `<td class="r nw">${Number(l.gst_rate)}% · ${esc(
            money(l.igst_amount),
          )}</td>`;
      return `<tr><td>${esc(l.line_no)}</td><td>${esc(
        invoiceLineName(l.description, l.size, l.color),
      )}${
        options ? `<div class="muted">${esc(options)}</div>` : ''
      }</td><td class="mono">${esc(l.hsn_code ?? '—')}</td><td class="r">${esc(
        l.quantity,
      )}</td><td class="r">${esc(money(l.unit_price))}</td><td class="r">${
        Number(l.discount) ? esc(money(l.discount)) : '—'
      }</td><td class="r">${esc(
        money(l.taxable_value),
      )}</td>${tax}<td class="r b">${esc(money(l.total))}</td></tr>`;
    })
    .join('');
  const taxHead = intra
    ? '<th class="r">CGST</th><th class="r">SGST</th>'
    : '<th class="r">IGST</th>';
  const taxable =
    invoice.taxable_value ?? Number(invoice.total) - Number(invoice.tax_amount);

  return `
<div class="head">
  <div>
    ${p('AllBoutiqs', 'brand')}
    ${p('TAX INVOICE', 'title')}
    ${p('Original for recipient', 'muted')}
    ${cashOnDelivery ? '<div class="cod">CASH ON DELIVERY ORDER</div>' : ''}
  </div>
  <div class="right">
    ${p(
      `${label('Invoice No: ')}<span class="mono b">${esc(
        invoice.invoice_number,
      )}</span>`,
    )}
    ${p(
      `${label('Invoice Date: ')}${esc(formatDateInWords(invoice.issued_at))}`,
    )}
    ${
      invoice.order_number
        ? p(
            `${label('Order No: ')}${esc(invoice.order_number)}${
              invoice.order_date
                ? ` · ${esc(formatDateInWords(invoice.order_date))}`
                : ''
            }`,
          )
        : ''
    }
    ${paymentMode ? p(`${label('Payment: ')}${esc(paymentMode)}`) : ''}
    ${ewb}
  </div>
</div>
<div class="cols">
  <div class="col">
    <div class="eyebrow">Sold by</div>
    ${p(esc(invoice.seller_legal_name ?? invoice.seller_name), 'name')}
    ${
      invoice.seller_legal_name
        ? p(`Boutique / Brand Name: ${esc(invoice.seller_name)}`, 'muted')
        : ''
    }
    ${p(lines(addressLines(invoice.seller_address)))}
    ${p(
      `State: ${esc(invoice.seller_state ?? '—')}${
        invoice.seller_state_code ? ` (${esc(invoice.seller_state_code)})` : ''
      }`,
    )}
    ${
      invoice.seller_gstin
        ? p(`GSTIN: <span class="mono">${esc(invoice.seller_gstin)}</span>`)
        : ''
    }
    ${
      invoice.seller_pan
        ? p(`PAN: <span class="mono">${esc(invoice.seller_pan)}</span>`)
        : ''
    }
  </div>
  <div class="col">
    <div class="eyebrow">${
      invoice.ship_to_name ? 'Bill to' : 'Bill to / Ship to'
    }</div>
    ${p(esc(invoice.billing_name), 'b')}
    ${p(lines(addressLines(invoice.billing_address)))}
    ${p(
      `State: ${esc(
        invoice.billing_state ?? invoice.billing_address?.state ?? '—',
      )}${esc(placeCode)}`,
    )}
    ${p(
      `Place of supply: ${esc(invoice.billing_state ?? '—')}${esc(placeCode)}`,
    )}
    ${p('Tax payable on reverse charge: No')}
  </div>
  ${
    invoice.ship_to_name
      ? `<div class="col">
    <div class="eyebrow">Ship to</div>
    ${p(esc(invoice.ship_to_name), 'b')}
    ${p(lines(addressLines(invoice.ship_to_address ?? null)))}
    ${p('For quality check and onward delivery to the customer', 'muted')}
  </div>`
      : ''
  }
</div>
<table>
  <thead><tr><th>#</th><th>Description</th><th>HSN</th><th class="r">Qty</th><th class="r">Price (incl. GST)</th><th class="r">Discount</th><th class="r">Taxable value</th>${taxHead}<th class="r">Total</th></tr></thead>
  <tbody>${rows}</tbody>
</table>
<div class="totals">
  ${p(
    `${label('Amount in words: ')}${esc(amountInWords(invoice.total))}`,
    'words',
  )}
  <div class="box">
    ${sum('Taxable value', money(taxable))}
    ${
      intra
        ? sum('CGST', money(invoice.cgst_amount)) +
          sum('SGST', money(invoice.sgst_amount))
        : sum('IGST', money(invoice.igst_amount))
    }
    ${sum('Total (incl. GST)', money(invoice.total), 'total')}
    ${
      cashOnDelivery
        ? p(
            'Payment: Cash on Delivery, paid in cash when the order is delivered',
            'right b',
          )
        : ''
    }
    ${
      Number(invoice.discount_amount) > 0
        ? p(
            `Includes this item's share of the order discount${
              invoice.discount_code ? ` (${esc(invoice.discount_code)})` : ''
            }: ${esc(money(invoice.discount_amount))}`,
            'right small',
          )
        : ''
    }
  </div>
</div>
<div class="foot">
  ${p(
    `Sold through ${esc(COMPANY.legalName)}, GSTIN ${esc(COMPANY.gstin)}`,
    'b',
  )}
  ${p(
    'Returns as per the AllBoutiqs Return &amp; Refund Policy (allboutiqs.com).',
  )}
  ${p(
    `Customer care: ${esc(COMPANY.supportEmail)} · ${esc(
      COMPANY.supportPhone,
    )} · WhatsApp ${esc(COMPANY.whatsapp)}`,
  )}
  ${p(`Subject to ${esc(COMPANY.jurisdiction)} jurisdiction.`)}
  ${p(
    'This is a computer-generated invoice issued electronically on behalf of the seller by AllBoutiqs Private Limited (e-commerce operator). No signature is required.',
    'muted',
  )}
</div>`;
}

// ---------- the boutique's credit note ----------

export function creditNoteHtml(note: CreditNote): string {
  const intra = note.supply_type !== 'inter_state';
  const rows = [...(note.credit_note_lines ?? [])]
    .sort((a, b) => a.line_no - b.line_no)
    .map(l => {
      const tax = intra
        ? `<td class="r nw">${Number(l.gst_rate) / 2}% · ${esc(
            money(l.cgst_amount),
          )}</td><td class="r nw">${Number(l.gst_rate) / 2}% · ${esc(
            money(l.sgst_amount),
          )}</td>`
        : `<td class="r nw">${Number(l.gst_rate)}% · ${esc(
            money(l.igst_amount),
          )}</td>`;
      return `<tr><td>${esc(l.line_no)}</td><td>${esc(
        invoiceLineDescription(l.description),
      )}</td><td class="mono">${esc(l.hsn_code ?? '—')}</td><td class="r">${esc(
        l.quantity,
      )}</td><td class="r">${esc(
        money(l.taxable_value),
      )}</td>${tax}<td class="r b">${esc(money(l.total))}</td></tr>`;
    })
    .join('');
  return `
<div class="head">
  <div>
    ${p('AllBoutiqs', 'brand')}
    ${p('CREDIT NOTE', 'title')}
    ${p('Original for recipient', 'muted')}
  </div>
  <div class="right">
    ${p(
      `${label('Credit Note No: ')}<span class="mono b">${esc(
        note.credit_note_number,
      )}</span>`,
    )}
    ${p(`${label('Date: ')}${esc(formatDateInWords(note.issued_at))}`)}
    ${
      note.invoice_number
        ? p(
            `${label('Against invoice: ')}<span class="mono">${esc(
              note.invoice_number,
            )}</span>${
              note.invoice_date
                ? ` · ${esc(formatDateInWords(note.invoice_date))}`
                : ''
            }`,
          )
        : ''
    }
    ${p(`${label('Order No: ')}${esc(orderNumber(note.order_id))}`)}
    ${
      note.reason
        ? p(
            `${label('Reason: ')}${esc(
              CREDIT_NOTE_REASON[note.reason] ?? note.reason,
            )}`,
          )
        : ''
    }
  </div>
</div>
<div class="cols">
  <div class="col">
    <div class="eyebrow">Issued by (seller)</div>
    ${p(esc(note.seller_legal_name ?? note.seller_name), 'name')}
    ${
      note.seller_legal_name
        ? p(`Boutique / Brand Name: ${esc(note.seller_name)}`, 'muted')
        : ''
    }
    ${
      note.seller_state_code
        ? p(`State code: ${esc(note.seller_state_code)}`)
        : ''
    }
    ${
      note.seller_gstin
        ? p(`GSTIN: <span class="mono">${esc(note.seller_gstin)}</span>`)
        : ''
    }
  </div>
  <div class="col">
    <div class="eyebrow">To</div>
    ${p(esc(note.billing_name ?? '—'), 'b')}
    ${note.billing_state ? p(`State: ${esc(note.billing_state)}`) : ''}
    ${
      note.place_of_supply_code
        ? p(`Place of supply: ${esc(note.place_of_supply_code)}`)
        : ''
    }
  </div>
</div>
<table>
  <thead><tr><th>#</th><th>Description</th><th>HSN</th><th class="r">Qty</th><th class="r">Taxable value</th>${
    intra
      ? '<th class="r">CGST</th><th class="r">SGST</th>'
      : '<th class="r">IGST</th>'
  }<th class="r">Total</th></tr></thead>
  <tbody>${rows}</tbody>
</table>
<div class="totals">
  ${p(
    `${label('Amount in words: ')}${esc(amountInWords(note.total))}`,
    'words',
  )}
  <div class="box">
    ${sum('Taxable value', money(note.taxable_value))}
    ${
      intra
        ? sum('CGST', money(note.cgst_amount)) +
          sum('SGST', money(note.sgst_amount))
        : sum('IGST', money(note.igst_amount))
    }
    ${sum('Total credit (incl. GST)', money(note.total), 'total')}
  </div>
</div>
<div class="foot">
  ${p(
    `Sold through ${esc(COMPANY.legalName)}, GSTIN ${esc(COMPANY.gstin)}`,
    'b',
  )}
  ${p(`Subject to ${esc(COMPANY.jurisdiction)} jurisdiction.`)}
  ${p(
    'This is a computer-generated credit note issued electronically on behalf of the seller by AllBoutiqs Private Limited (e-commerce operator). No signature is required.',
    'muted',
  )}
</div>`;
}

// ---------- AllBoutiqs' own invoice and credit note ----------

function platformParties(doc: PlatformInvoice, billTo: string, cin: boolean) {
  return `
<div class="cols">
  <div class="col">
    <div class="eyebrow">Supplier</div>
    ${p(esc(COMPANY.legalName), 'b')}
    ${p(esc(COMPANY.officeAddress))}
    ${p(`State: ${esc(COMPANY.state)} (24)`)}
    ${p(`GSTIN: <span class="mono">${esc(COMPANY.gstin)}</span>`)}
    ${cin ? p(`CIN: ${esc(COMPANY.cin)}`) : ''}
  </div>
  <div class="col">
    <div class="eyebrow">${esc(billTo)}</div>
    ${p(esc(doc.billing_name ?? '—'), 'b')}
    ${billingLines(doc.billing_address)
      .map(l => p(esc(l)))
      .join('')}
    ${p(
      `Place of supply: ${esc(doc.billing_state ?? '—')}${
        doc.place_of_supply_code ? ` (${esc(doc.place_of_supply_code)})` : ''
      }`,
    )}
    ${billTo === 'Bill to' ? p('Tax payable on reverse charge: No') : ''}
  </div>
</div>`;
}

function platformAmounts(
  doc: PlatformInvoice,
  withFee: boolean,
  totalLabel: string,
) {
  const intra = doc.supply_type === 'intra_state';
  const rate = Number(doc.gst_rate);
  const rows = platformLines(doc, withFee)
    .map(
      ([name, amount], i) =>
        `<tr><td>${i + 1}</td><td>${esc(name)}</td><td class="mono">${esc(
          doc.sac_code,
        )}</td><td class="r">${esc(money(amount))}</td></tr>`,
    )
    .join('');
  return `
<table>
  <thead><tr><th>#</th><th>Description</th><th>SAC</th><th class="r">Amount (incl. GST)</th></tr></thead>
  <tbody>${rows}</tbody>
</table>
<div class="totals">
  ${p(
    `${label('Amount in words: ')}${esc(amountInWords(Number(doc.total)))}`,
    'words',
  )}
  <div class="box">
    ${sum('Taxable value', money(doc.taxable_value))}
    ${
      intra
        ? sum(`CGST ${rate / 2}%`, money(doc.cgst_amount)) +
          sum(`SGST ${rate / 2}%`, money(doc.sgst_amount))
        : sum(`IGST ${rate}%`, money(doc.igst_amount))
    }
    ${sum(totalLabel, money(doc.total), 'total')}
  </div>
</div>`;
}

export function platformInvoiceHtml(invoice: PlatformInvoice): string {
  return `
<div class="head">
  <div>
    ${p('TAX INVOICE', 'title')}
    ${p('AllBoutiqs services · Original for recipient', 'muted')}
  </div>
  <div class="right">
    ${p(
      `${label('Invoice No: ')}<span class="mono b">${esc(
        invoice.invoice_number,
      )}</span>`,
    )}
    ${p(
      `${label('Invoice Date: ')}${esc(formatDateInWords(invoice.issued_at))}`,
    )}
  </div>
</div>
${platformParties(invoice, 'Bill to', true)}
${platformAmounts(invoice, true, 'Total (incl. GST)')}
<div class="foot">${p(
    'This is a computer-generated invoice and does not need a signature.',
    'muted',
  )}</div>`;
}

export function platformCreditNoteHtml(note: PlatformCreditNote): string {
  return `
<div class="head">
  <div>
    ${p('CREDIT NOTE', 'title')}
    ${p('AllBoutiqs services · Original for recipient', 'muted')}
  </div>
  <div class="right">
    ${p(
      `${label('Credit Note No: ')}<span class="mono b">${esc(
        note.credit_note_number,
      )}</span>`,
    )}
    ${p(`${label('Date: ')}${esc(formatDateInWords(note.issued_at))}`)}
    ${p(
      `${label('Against invoice: ')}<span class="mono">${esc(
        note.invoice_number,
      )}</span> · ${esc(formatDateInWords(note.invoice_date))}`,
    )}
    ${p(`${label('Order No: ')}${esc(orderNumber(note.order_id))}`)}
    ${p(`${label('Reason: ')}Order cancelled`)}
  </div>
</div>
${platformParties(note, 'To', false)}
${platformAmounts(note, false, 'Total credit (incl. GST)')}
<div class="foot">${p(
    'This is a computer-generated credit note and does not need a signature.',
    'muted',
  )}</div>`;
}

// ---------- a refund's receipt ----------

export function refundReceiptHtml(
  refund: Refund,
  customerName: string | undefined,
): string {
  const field = (name: string, value: string, mono = false) =>
    `<div>${p(esc(name), 'small')}${p(esc(value), mono ? 'mono' : '')}</div>`;
  return `
<div class="receipt">
  <div class="top">
    ${p('AllBoutiqs', 'brandSerif')}
    ${p(`${esc(COMPANY.supportEmail)} · ${esc(COMPANY.supportPhone)}`, 'small')}
    ${p('Refund Receipt', 'b')}
  </div>
  <div class="grid">
    ${field('Order Reference', orderNumber(refund.order_id), true)}
    ${field('Refund Date', formatDateInWords(refund.initiated_at))}
    ${field('Customer', customerName || '-')}
    ${field('Razorpay Refund ID', refund.razorpay_refund_id || '-', true)}
  </div>
  <div class="rule">
    ${p('Refund Reason', 'small')}
    ${p(esc(refund.reason || '-'))}
  </div>
  <div class="rule sum"><span class="b">Amount Refunded</span><span class="amount">${esc(
    formatINR(Number(refund.amount)),
  )}</span></div>
  ${
    refund.gateway_processed_at
      ? `<div class="rule">${p(
          `Processed by Razorpay on ${esc(
            formatDateTimeInWords(refund.gateway_processed_at),
          )}. Bank credit to your original payment method can take a few additional days to reflect.`,
          'small',
        )}</div>`
      : ''
  }
</div>`;
}
