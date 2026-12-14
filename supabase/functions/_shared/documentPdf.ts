import { PDFDocument, type PDFFont, type PDFPage, StandardFonts, rgb } from "npm:pdf-lib@1.17.1";
import { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { COMPANY } from "./company.ts";
import { formatDate } from "./dates.ts";
import { amountInWords } from "./amountInWords.ts";
import { invoiceLineName } from "./invoiceLine.ts";
import { itemOptionsLabel } from "./itemOptions.ts";
import { paymentModeName } from "./paidVia.ts";

// The boutique's tax invoice and the delivery challan as PDF files, for the
// courier: Shiprocket takes an e-way bill booking only with a link to the
// PDF of the document the e-way bill was made on (ewaybill_invoice -
// Shiprocket support, 10 Dec 2026; we had sent the invoice number). The
// screens print the same documents from the browser (InvoiceDownloadButton,
// DeliveryChallanButton); these say the same things.
//
// Built from the stored rows each time: an issued invoice / challan never
// changes. Standard PDF fonts only (no font file to ship), so ₹ is written
// "Rs." and a character those fonts don't have prints as "?".

type Row = Record<string, any>;
type Address = { address_line1?: string; address_line2?: string; city?: string; state?: string; pincode?: string } | null;

export interface PdfFile {
  bytes: Uint8Array;
  number: string;
  filename: string;
}

// ---------- page layout ----------

const PAGE_W = 595.28; // A4
const PAGE_H = 841.89;
const M = 36;
const W = PAGE_W - 2 * M;
const BOTTOM = M + 12; // the page number goes below this
const INK = rgb(0.1, 0.1, 0.1);
const MUTED = rgb(0.42, 0.42, 0.42);
const RULE = rgb(0.78, 0.78, 0.78);
const BODY = 8.5;
const SMALL = 7.5;
const CAPTION = 6.5;
// AllBoutiqs' name on top of the tax invoice and the seller's name: one size.
const SELLER_NAME = 12;

interface Run {
  text: string;
  size?: number;
  bold?: boolean;
  muted?: boolean;
  // Printed muted before the text, on its first line ("Invoice No: ").
  label?: string;
  // A border round it (CASH ON DELIVERY ORDER).
  boxed?: boolean;
  // Space above it.
  gap?: number;
}

interface Line {
  text: string;
  label: string;
  size: number;
  bold: boolean;
  muted: boolean;
  boxed: boolean;
  gap: number;
}

const lineHeight = (l: Line) => l.size * 1.38 + (l.boxed ? 6 : 0) + l.gap;

class Sheet {
  readonly pages: PDFPage[] = [];
  page!: PDFPage;
  y = 0;
  private readonly chars: Set<number>;

  constructor(
    readonly doc: PDFDocument,
    private readonly regular: PDFFont,
    private readonly heavy: PDFFont,
  ) {
    this.chars = new Set(regular.getCharacterSet());
    this.newPage();
  }

  newPage() {
    this.page = this.doc.addPage([PAGE_W, PAGE_H]);
    this.pages.push(this.page);
    this.y = PAGE_H - M;
  }

  // A new page unless h more points fit on this one; true when it turned.
  room(h: number): boolean {
    if (this.y - h >= BOTTOM) return false;
    this.newPage();
    return true;
  }

  font(bold = false) {
    return bold ? this.heavy : this.regular;
  }

  // What the standard fonts can print.
  clean(value: unknown): string {
    const text = String(value ?? "")
      .replace(/₹\s?/g, "Rs. ")
      .replace(/[‘’]/g, "'")
      .replace(/[“”]/g, '"')
      // Any run of white space is one space - except a no-break space,
      // which keeps "Rs. 600.00" on one line.
      .replace(/[^\S ]+/g, " ")
      .trim();
    return [...text].map((ch) => (this.chars.has(ch.codePointAt(0)!) ? ch : "?")).join("");
  }

  widthOf(text: string, size: number, bold = false) {
    return this.font(bold).widthOfTextAtSize(text, size);
  }

  wrap(text: string, size: number, width: number, bold = false): string[] {
    const lines: string[] = [];
    let current = "";
    for (let word of text.split(" ").filter(Boolean)) {
      const next = current ? `${current} ${word}` : word;
      if (this.widthOf(next, size, bold) <= width) {
        current = next;
        continue;
      }
      if (current) lines.push(current);
      // A word wider than the column is cut.
      while (this.widthOf(word, size, bold) > width && word.length > 1) {
        let cut = word.length - 1;
        while (cut > 1 && this.widthOf(word.slice(0, cut), size, bold) > width) cut--;
        lines.push(word.slice(0, cut));
        word = word.slice(cut);
      }
      current = word;
    }
    if (current) lines.push(current);
    return lines.length ? lines : [""];
  }

  layout(runs: Run[], width: number): Line[] {
    const lines: Line[] = [];
    for (const run of runs) {
      const size = run.size ?? BODY;
      const bold = !!run.bold;
      const label = this.clean(run.label);
      const text = this.clean(run.text);
      const wrapped = this.wrap(label ? `${label} ${text}` : text, size, width - (run.boxed ? 8 : 0), bold);
      wrapped.forEach((t, i) => {
        // The label stays muted only where it is whole on the first line.
        const hasLabel = i === 0 && !!label && t.startsWith(`${label} `);
        lines.push({
          text: hasLabel ? t.slice(label.length + 1) : t,
          label: hasLabel ? label : "",
          size,
          bold,
          muted: !!run.muted,
          boxed: !!run.boxed,
          gap: i === 0 ? (run.gap ?? 0) : 0,
        });
      });
    }
    return lines;
  }

  height(lines: Line[]) {
    return lines.reduce((s, l) => s + lineHeight(l), 0);
  }

  // Lines from top down at x, left or right aligned within width.
  drawLines(lines: Line[], x: number, top: number, width: number, align: "left" | "right" = "left") {
    let cursor = top;
    for (const l of lines) {
      cursor -= l.gap;
      const baseline = cursor - l.size - (l.boxed ? 3 : 0);
      const labelText = l.label ? `${l.label} ` : "";
      const labelWidth = labelText ? this.widthOf(labelText, l.size, l.bold) : 0;
      const total = labelWidth + this.widthOf(l.text, l.size, l.bold);
      const pad = l.boxed ? 4 : 0;
      const start = align === "right" ? x + width - total - pad : x + pad;
      if (labelText) this.page.drawText(labelText, { x: start, y: baseline, size: l.size, font: this.font(l.bold), color: MUTED });
      this.page.drawText(l.text, {
        x: start + labelWidth,
        y: baseline,
        size: l.size,
        font: this.font(l.bold),
        color: l.muted ? MUTED : INK,
      });
      if (l.boxed) {
        this.page.drawRectangle({
          x: start - 4,
          y: baseline - 4,
          width: total + 8,
          height: l.size + 7,
          borderColor: INK,
          borderWidth: 1.2,
        });
      }
      cursor -= lineHeight(l) - l.gap;
    }
  }

  rule(thickness = 0.5, color = RULE) {
    this.page.drawLine({ start: { x: M, y: this.y }, end: { x: M + W, y: this.y }, thickness, color });
  }

  // Two blocks side by side, moving down past the taller.
  pair(left: Run[], right: Run[], rightAlign = false, gap = 10) {
    const half = (W - 16) / 2;
    const l = this.layout(left, half);
    const r = this.layout(right, half);
    const h = Math.max(this.height(l), this.height(r));
    this.room(h);
    this.drawLines(l, M, this.y, half);
    this.drawLines(r, M + half + 16, this.y, half, rightAlign ? "right" : "left");
    this.y -= h + gap;
  }

  // Full-width text.
  para(runs: Run[], gap = 0) {
    const lines = this.layout(runs, W);
    this.room(this.height(lines));
    this.drawLines(lines, M, this.y, W);
    this.y -= this.height(lines) + gap;
  }

  table(columns: Column[], rows: Run[][][]) {
    const header = () => {
      const cells = columns.map((c) => this.layout([{ text: c.title, size: SMALL, bold: true }], c.width - 4));
      const h = Math.max(...cells.map((c) => this.height(c))) + 6;
      this.room(h + 20);
      this.rule(0.8, INK);
      let x = M;
      cells.forEach((cell, i) => {
        this.drawLines(cell, x, this.y - 3, columns[i].width - 4, columns[i].align);
        x += columns[i].width;
      });
      this.y -= h;
      this.rule(0.8, INK);
    };
    header();
    for (const row of rows) {
      const cells = row.map((runs, i) => this.layout(runs, columns[i].width - 4));
      const h = Math.max(...cells.map((c) => this.height(c))) + 6;
      if (this.room(h)) header();
      let x = M;
      cells.forEach((cell, i) => {
        this.drawLines(cell, x, this.y - 3, columns[i].width - 4, columns[i].align);
        x += columns[i].width;
      });
      this.y -= h;
      this.rule();
    }
    this.y -= 10;
  }

  // Amount in words on the left, the totals on the right.
  totals(words: Run[], rows: { label: string; value: string; strong?: boolean }[], notes: Run[]) {
    const rightW = 210;
    const leftW = W - rightW - 20;
    const left = this.layout(words, leftW);
    const rowH = BODY * 1.6;
    const noteLines = this.layout(notes, rightW);
    const strong = rows.filter((r) => r.strong).length * 3;
    const h = Math.max(this.height(left), rows.length * rowH + strong + 4 + this.height(noteLines));
    this.room(h);
    this.drawLines(left, M, this.y, leftW);
    const x = M + W - rightW;
    let y = this.y;
    for (const r of rows) {
      const size = r.strong ? BODY + 1.5 : BODY;
      if (r.strong) {
        this.page.drawLine({ start: { x, y: y - 1 }, end: { x: x + rightW, y: y - 1 }, thickness: 0.8, color: INK });
        y -= 3;
      }
      const label = this.clean(r.label);
      const value = this.clean(r.value);
      this.page.drawText(label, { x, y: y - size, size, font: this.font(r.strong), color: r.strong ? INK : MUTED });
      this.page.drawText(value, {
        x: x + rightW - this.widthOf(value, size, r.strong),
        y: y - size,
        size,
        font: this.font(r.strong),
        color: INK,
      });
      y -= rowH;
    }
    this.drawLines(noteLines, x, y - 2, rightW, "right");
    this.y -= h + 12;
  }

  // "Invoice AB0001/2627/0013 · Page 1 of 2" at the foot of every page.
  numberPages(label: string) {
    const n = this.pages.length;
    this.pages.forEach((page, i) => {
      const text = this.clean(`${label} · Page ${i + 1} of ${n}`);
      page.drawText(text, {
        x: M + W - this.widthOf(text, CAPTION),
        y: M - 6,
        size: CAPTION,
        font: this.regular,
        color: MUTED,
      });
    });
  }
}

interface Column {
  title: string;
  width: number;
  align?: "left" | "right";
}

async function newSheet(title: string, created: string | null) {
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  doc.setAuthor(COMPANY.legalName);
  doc.setCreator("AllBoutiqs");
  doc.setProducer("AllBoutiqs");
  if (created) doc.setCreationDate(new Date(created));
  const sheet = new Sheet(doc, await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold));
  return sheet;
}

async function finish(sheet: Sheet, pageLabel: string) {
  sheet.numberPages(pageLabel);
  // Classic cross-reference table: the plainest PDF, for any reader.
  return await sheet.doc.save({ useObjectStreams: false });
}

// ---------- formatting ----------

const money = (n: unknown) =>
  Number(n ?? 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rupees = (n: unknown) => `Rs. ${money(n)}`;
const pct = (n: unknown) => `${Number(n)}%`;
const caption = (text: string): Run => ({ text: text.toUpperCase(), size: CAPTION, muted: true });
const formatEwb = (n: string) => n.replace(/(\d{4})(?=\d)/g, "$1 ");
const filePart = (s: string) => s.replace(/[^A-Za-z0-9-]+/g, "-");

// The invoice: street, then "City - PIN" (its state has a line of its own).
const invoiceAddress = (a: Address): Run[] =>
  a
    ? [[a.address_line1, a.address_line2].filter(Boolean).join(", "), [a.city, a.pincode].filter(Boolean).join(" - ")]
        .filter(Boolean)
        .map((text) => ({ text }))
    : [];

// The challan: street, then "City, State, PIN".
const challanAddress = (a: Address): Run[] =>
  a
    ? [[a.address_line1, a.address_line2].filter(Boolean).join(", "), [a.city, a.state, a.pincode].filter(Boolean).join(", ")]
        .filter(Boolean)
        .map((text) => ({ text }))
    : [];

// The legs an invoice's own e-way bills can be (see invoicePdf).
const LEGS: Record<string, string> = {
  boutique_to_customer: "Boutique to customer",
  boutique_to_warehouse: "Boutique to AllBoutiqs warehouse",
  warehouse_to_customer: "AllBoutiqs warehouse to customer",
};

// ---------- tax invoice ----------

export interface InvoiceDocument {
  invoice: Row;
  lines: Row[];
  ewayBills: Row[];
  paymentMode: string | null;
  cashOnDelivery: boolean;
}

export async function renderInvoicePdf({ invoice, lines, ewayBills, paymentMode, cashOnDelivery }: InvoiceDocument): Promise<Uint8Array> {
  const sheet = await newSheet(`Tax invoice ${invoice.invoice_number}`, invoice.issued_at);
  const intra = invoice.supply_type !== "inter_state";

  // AllBoutiqs at the very top, the title under it, and the seller's name
  // below in the same size (Consumer Protection (E-Commerce) Rule 4(14)) -
  // as InvoiceDownloadButton.
  const left: Run[] = [
    { text: "AllBoutiqs", size: SELLER_NAME, bold: true },
    { text: "TAX INVOICE", size: 16, bold: true },
    { text: "Original for recipient", muted: true },
  ];
  if (cashOnDelivery) left.push({ text: "CASH ON DELIVERY ORDER", size: 10, bold: true, boxed: true, gap: 6 });
  const right: Run[] = [
    { label: "Invoice No:", text: invoice.invoice_number, bold: true },
    { label: "Invoice Date:", text: formatDate(invoice.issued_at) },
  ];
  if (invoice.order_number) {
    right.push({
      label: "Order No:",
      text: `${invoice.order_number}${invoice.order_date ? ` · ${formatDate(invoice.order_date)}` : ""}`,
    });
  }
  if (paymentMode) right.push({ label: "Payment:", text: paymentMode });
  for (const b of ewayBills) {
    const parts = [formatEwb(String(b.ewb_number))];
    if (b.ewb_date) parts.push(formatDate(b.ewb_date));
    if (ewayBills.length > 1 && b.leg) parts.push(LEGS[b.leg] ?? String(b.leg).replace(/_/g, " "));
    if (b.document_type === "delivery_challan" && b.document_number) parts.push(`on challan ${b.document_number}`);
    right.push({ label: "E-way bill:", text: parts.join(" · ") });
  }
  sheet.pair(left, right, true, 6);
  sheet.rule(1.5, INK);
  sheet.y -= 12;

  const seller: Run[] = [caption("Sold by"), { text: invoice.seller_legal_name ?? invoice.seller_name, size: SELLER_NAME, bold: true }];
  if (invoice.seller_legal_name) seller.push({ text: `Boutique / Brand Name: ${invoice.seller_name}`, muted: true });
  seller.push(...invoiceAddress(invoice.seller_address));
  seller.push({ text: `State: ${invoice.seller_state ?? "-"}${invoice.seller_state_code ? ` (${invoice.seller_state_code})` : ""}` });
  if (invoice.seller_gstin) seller.push({ label: "GSTIN:", text: invoice.seller_gstin });
  if (invoice.seller_pan) seller.push({ label: "PAN:", text: invoice.seller_pan });

  const posCode = invoice.place_of_supply_code ? ` (${invoice.place_of_supply_code})` : "";
  const buyer: Run[] = [
    caption(invoice.ship_to_name ? "Bill to" : "Bill to / Ship to"),
    { text: invoice.billing_name, size: 10, bold: true },
    ...invoiceAddress(invoice.billing_address),
    { text: `State: ${invoice.billing_state ?? invoice.billing_address?.state ?? "-"}${posCode}` },
    { text: `Place of supply: ${invoice.billing_state ?? "-"}${posCode}` },
    { text: "Tax payable on reverse charge: No" },
  ];
  if (invoice.ship_to_name) {
    buyer.push(
      { ...caption("Ship to"), gap: 8 },
      { text: invoice.ship_to_name, size: 10, bold: true },
      ...invoiceAddress(invoice.ship_to_address),
      { text: "For quality check and onward delivery to the customer", muted: true },
    );
  }
  sheet.pair(seller, buyer, false, 14);

  const right_ = "right" as const;
  const columns: Column[] = [
    { title: "#", width: 14 },
    { title: "Description", width: 150 },
    { title: "HSN", width: 34 },
    { title: "Qty", width: 22, align: right_ },
    { title: "Price (incl. GST)", width: 54, align: right_ },
    { title: "Discount", width: 44, align: right_ },
    { title: "Taxable value", width: 54, align: right_ },
    ...(intra
      ? [
          { title: "CGST", width: 50, align: right_ },
          { title: "SGST", width: 50, align: right_ },
        ]
      : [{ title: "IGST", width: 100, align: right_ }]),
    { title: "Total", width: W - 472, align: right_ },
  ];
  const rows = lines.map((l) => {
    const options = itemOptionsLabel(l);
    const description: Run[] = [{ text: invoiceLineName(String(l.description), l.size, l.color), size: SMALL }];
    if (options) description.push({ text: options, size: SMALL, muted: true });
    const cell = (text: string, bold = false): Run[] => [{ text, size: SMALL, bold }];
    const tax = (rate: number, amount: unknown): Run[] => [
      { text: pct(rate), size: SMALL, muted: true },
      { text: money(amount), size: SMALL },
    ];
    return [
      cell(String(l.line_no)),
      description,
      cell(l.hsn_code ?? "-"),
      cell(String(l.quantity)),
      cell(money(l.unit_price)),
      cell(Number(l.discount) ? money(l.discount) : "-"),
      cell(money(l.taxable_value)),
      ...(intra
        ? [tax(Number(l.gst_rate) / 2, l.cgst_amount), tax(Number(l.gst_rate) / 2, l.sgst_amount)]
        : [tax(Number(l.gst_rate), l.igst_amount)]),
      cell(money(l.total), true),
    ];
  });
  sheet.table(columns, rows);

  const taxable = invoice.taxable_value ?? Number(invoice.total) - Number(invoice.tax_amount);
  const notes: Run[] = [];
  if (cashOnDelivery) {
    notes.push({ text: "Payment: Cash on Delivery, paid in cash when the order is delivered", bold: true, gap: 2 });
  }
  if (Number(invoice.discount_amount) > 0) {
    notes.push({
      text: `Includes this item's share of the order discount${invoice.discount_code ? ` (${invoice.discount_code})` : ""}: ${rupees(invoice.discount_amount)}`,
      size: CAPTION,
      muted: true,
      gap: 2,
    });
  }
  sheet.totals(
    [{ label: "Amount in words:", text: amountInWords(Number(invoice.total)) }],
    [
      { label: "Taxable value", value: rupees(taxable) },
      ...(intra
        ? [
            { label: "CGST", value: rupees(invoice.cgst_amount) },
            { label: "SGST", value: rupees(invoice.sgst_amount) },
          ]
        : [{ label: "IGST", value: rupees(invoice.igst_amount) }]),
      { label: "Total (incl. GST)", value: rupees(invoice.total), strong: true },
    ],
    notes,
  );

  sheet.rule();
  sheet.y -= 8;
  sheet.para([
    { text: `Sold through ${COMPANY.legalName}, GSTIN ${COMPANY.gstin}`, size: SMALL, bold: true },
    { text: "Returns as per the AllBoutiqs Return & Refund Policy (allboutiqs.com).", size: SMALL },
    { text: `Customer care: ${COMPANY.supportEmail} · ${COMPANY.supportPhone} · WhatsApp ${COMPANY.whatsapp}`, size: SMALL },
    { text: `Subject to ${COMPANY.jurisdiction} jurisdiction.`, size: SMALL },
    // CA-approved wording, exactly (client corrections Part 2, A10.4).
    {
      text:
        "This is a computer-generated invoice issued electronically on behalf of the seller by AllBoutiqs Private " +
        "Limited (e-commerce operator). No signature is required.",
      size: SMALL,
      muted: true,
    },
  ]);

  return await finish(sheet, `Invoice ${invoice.invoice_number}`);
}

// ---------- delivery challan ----------

export interface ChallanDocument {
  challan: Row;
  invoice: Row;
  // What moves: the e-way bill's goods when it lists them (a return moves
  // only some pieces), otherwise the invoice's lines.
  lines: Row[];
  ewbNumbers: string[];
}

export async function renderChallanPdf({ challan, invoice, lines, ewbNumbers }: ChallanDocument): Promise<Uint8Array> {
  const sheet = await newSheet(`Delivery challan ${challan.challan_number}`, challan.issued_at);
  const intra = invoice.supply_type !== "inter_state";

  const right: Run[] = [
    { label: "Challan No:", text: challan.challan_number, bold: true },
    { label: "Date:", text: formatDate(challan.issued_at) },
    { label: "Against invoice:", text: `${invoice.invoice_number} · ${formatDate(invoice.issued_at)}` },
  ];
  if (invoice.order_number) right.push({ label: "Order No:", text: invoice.order_number });
  for (const n of ewbNumbers) right.push({ label: "E-way bill:", text: formatEwb(n), bold: true });
  sheet.pair(
    [
      { text: "DELIVERY CHALLAN", size: 16, bold: true },
      { text: challan.reason, muted: true },
    ],
    right,
    true,
    6,
  );
  sheet.rule(1.5, INK);
  sheet.y -= 12;

  const supplier: Run[] = [
    caption("Supplier (bill from)"),
    { text: invoice.seller_legal_name ?? invoice.seller_name, size: 10, bold: true },
    ...challanAddress(invoice.seller_address),
  ];
  if (invoice.seller_gstin) supplier.push({ label: "GSTIN:", text: invoice.seller_gstin });
  sheet.pair(
    supplier,
    [caption("Dispatch from"), { text: challan.dispatch_from_name, size: 10, bold: true }, ...challanAddress(challan.dispatch_from_address)],
    false,
    10,
  );
  sheet.pair(
    [
      caption("Bill to"),
      { text: invoice.billing_name, size: 10, bold: true },
      {
        text: `Unregistered · Place of supply: ${invoice.billing_state ?? "-"}${invoice.place_of_supply_code ? ` (${invoice.place_of_supply_code})` : ""}`,
      },
    ],
    [caption("Ship to"), { text: challan.ship_to_name, size: 10, bold: true }, ...challanAddress(challan.ship_to_address)],
    false,
    14,
  );

  const columns: Column[] = [
    { title: "#", width: 14 },
    { title: "Description", width: 220 },
    { title: "HSN", width: 40 },
    { title: "Qty", width: 30, align: "right" },
    { title: "Taxable value", width: 70, align: "right" },
    { title: intra ? "CGST + SGST" : "IGST", width: 79.28, align: "right" },
    { title: "Value", width: W - 453.28, align: "right" },
  ];
  const rows = lines.map((l, i) => {
    const options = itemOptionsLabel(l);
    const description: Run[] = [{ text: invoiceLineName(String(l.description), l.size, l.color), size: SMALL }];
    if (options) description.push({ text: options, size: SMALL, muted: true });
    const cell = (text: string, bold = false): Run[] => [{ text, size: SMALL, bold }];
    const gst = Number(l.cgst_amount ?? 0) + Number(l.sgst_amount ?? 0) + Number(l.igst_amount ?? 0);
    return [
      cell(String(l.line_no ?? i + 1)),
      description,
      cell(l.hsn_code ?? "-"),
      cell(String(l.quantity)),
      cell(money(l.taxable_value)),
      [
        { text: pct(l.gst_rate), size: SMALL, muted: true },
        { text: money(gst), size: SMALL },
      ],
      cell(money(l.total), true),
    ];
  });
  sheet.table(columns, rows);

  sheet.totals(
    [{ label: "Value in words:", text: amountInWords(Number(challan.value)) }],
    [{ label: "Value (incl. GST)", value: rupees(challan.value), strong: true }],
    [],
  );

  sheet.rule();
  sheet.y -= 8;
  sheet.para([
    {
      text:
        `Not a tax invoice: these goods were invoiced to the customer on ${invoice.invoice_number}. ` +
        `This challan covers their movement from ${challan.dispatch_from_name} to ${challan.ship_to_name}.`,
      size: SMALL,
    },
    { text: `Issued on behalf of the supplier through ${COMPANY.legalName}, GSTIN ${COMPANY.gstin}`, size: SMALL, bold: true },
    { text: "Computer-generated; no signature needed.", size: SMALL, muted: true },
  ]);

  return await finish(sheet, `Challan ${challan.challan_number}`);
}

// ---------- from the database ----------

// The PDF of an issued invoice, or null when there's none with that id.
export async function invoicePdf(supabase: SupabaseClient, invoiceId: string): Promise<PdfFile | null> {
  const { data: invoice, error } = await supabase.from("invoices").select("*").eq("id", invoiceId).maybeSingle();
  if (error) throw error;
  if (!invoice) return null;
  const [{ data: lines, error: linesErr }, { data: order, error: orderErr }, { data: ewayBills, error: billsErr }] = await Promise.all([
    supabase.from("invoice_lines").select("*").eq("invoice_id", invoice.id).order("line_no"),
    // "*": paid_via exists only from migration 20261124100000 on.
    supabase.from("orders").select("*").eq("id", invoice.order_id).maybeSingle(),
    // As generate-invoice: the e-way bills the goods travelled on under it.
    supabase
      .from("eway_bills")
      .select("ewb_number, ewb_date, leg, document_type, document_number")
      .eq("invoice_id", invoice.id)
      .in("leg", Object.keys(LEGS))
      .is("return_request_id", null)
      .is("send_back_id", null)
      .eq("status", "active")
      .not("ewb_number", "is", null)
      .order("created_at"),
  ]);
  if (linesErr) throw linesErr;
  if (orderErr) throw orderErr;
  if (billsErr) throw billsErr;
  const bytes = await renderInvoicePdf({
    invoice,
    lines: lines ?? [],
    ewayBills: ewayBills ?? [],
    paymentMode: order ? paymentModeName(order) : null,
    cashOnDelivery: order?.payment_method === "cod",
  });
  return { bytes, number: invoice.invoice_number, filename: `invoice-${filePart(invoice.invoice_number)}.pdf` };
}

// The PDF of a delivery challan, or null when there's none with that id.
export async function challanPdf(supabase: SupabaseClient, challanId: string): Promise<PdfFile | null> {
  const { data: challan, error } = await supabase.from("delivery_challans").select("*").eq("id", challanId).maybeSingle();
  if (error) throw error;
  if (!challan) return null;
  const [{ data: invoice, error: invoiceErr }, { data: invoiceLines, error: linesErr }, { data: bills, error: billsErr }] =
    await Promise.all([
      supabase.from("invoices").select("*").eq("id", challan.invoice_id).maybeSingle(),
      supabase.from("invoice_lines").select("*").eq("invoice_id", challan.invoice_id).order("line_no"),
      supabase
        .from("eway_bills")
        .select("ewb_number, status, items")
        .eq("challan_id", challan.id)
        .neq("status", "cancelled")
        .order("created_at", { ascending: false }),
    ]);
  if (invoiceErr) throw invoiceErr;
  if (linesErr) throw linesErr;
  if (billsErr) throw billsErr;
  if (!invoice) return null;
  const goods = (bills ?? []).find((b) => Array.isArray(b.items) && b.items.length)?.items as Row[] | undefined;
  const bytes = await renderChallanPdf({
    challan,
    invoice,
    lines: goods ?? invoiceLines ?? [],
    ewbNumbers: (bills ?? [])
      .filter((b) => b.status === "active" && b.ewb_number)
      .map((b) => String(b.ewb_number)),
  });
  return { bytes, number: challan.challan_number, filename: `challan-${filePart(challan.challan_number)}.pdf` };
}
