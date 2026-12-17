import type { WorkBook, WorkSheet } from "xlsx";
import type { ProductFormData, ProductSpecification, ProductVariant } from "@/hooks/useProducts";
import { CUSTOMISATION_PCTS } from "@/lib/customisation";
import { formatINR } from "@/lib/format";
import { valueForCustomerPrice, type GstRule } from "@/lib/gst";
import { titleCase } from "@/lib/text";
import { uuid } from "@/lib/uuid";
import {
  AI_MADE_ROW,
  COLOUR_SR_RE,
  EMPTY,
  EXAMPLE_SR_RE,
  FREE_SIZE,
  MAIN_SR_RE,
  SIZE_ORDER,
  expandSizeRange,
  findListingSheet,
  headerKey,
  nameKey,
  oneLine,
  parseAi,
  parseListingType,
  parseNumber,
  readCell,
  sheetEnd,
  skuKey,
  type CellValue,
  type ListingParseResult,
  type ListingProduct,
  type ListingRowError,
  type ListingType,
  type Parsed,
} from "@/lib/listingSheetImport";

// The AllBoutiqs product listing sheet, v12 (client's "Listing excel V43 -
// FINAL v12", shown in the 28 Nov 2026 tutorial video) -> new products.
// What changed from v11 (listingSheetImport.ts, still read for old files):
//   * MRP ₹ is the full price for 1 piece, GST and courier inside, with an
//     optional Discount % - the Product Value (excl. GST) is worked back
//     from it with the category's GST rule, the way the sheet does;
//   * one Dispatch days box for Made to Order and Ready to Ship;
//   * Extra charge for bigger sizes (e.g. XXL to 3XL + 10% or + ₹500):
//     those sizes' variants cost more;
//   * Colour is optional, customisation is for both listing types, Return &
//     refund / COD / AI in photos / I confirm can be set once in row 1;
//   * a colour row (2A, 2B) finds its product by its number, anywhere in the
//     sheet, and copies every empty box from it.
// FINAL v22 (17 Dec 2026) reads the same way: Made to Order is a real Made to
// Order listing (no stock, no When sold out), and a bigger-size range may
// hold a size with no stock. Ready to Ship with When sold out = Make to
// order: a size box with 0 typed in is a size the boutique makes but has
// none of now - it is listed at stock 0, so the customer can order it made
// to order.
// A row goes in when the sheet's own Status would show ✓ and it is
// confirmed - the checks below are the sheet's (its hidden Calc tab, column
// "miss"), plus what the database needs (a real AllBoutiqs category, a price
// that GST allows, SKUs not used before). The sheet's automatic columns
// (HSN, courier, GST, selling price, product value) are never read.
// Pure: no database calls. A problem in any row stops its whole product.

export type Col =
  | "sr"
  | "listingType"
  | "sku"
  | "category"
  | "fabric"
  | "colour"
  | "mrp"
  | "discountPct"
  | "sizeRange"
  | "bigSizes"
  | "bigPct"
  | "bigRs"
  | "dispatchDays"
  | "soldOut"
  | "soldOutRs"
  | "soldOutDays"
  | "photos"
  | "customisation"
  | "customisationPct"
  | "customisationDays"
  | "pack"
  | "pieces"
  | "returnable"
  | "cod"
  | "blouse"
  | "lining"
  | "model"
  | "wash"
  | "work"
  | "occasion"
  | "name"
  | "description"
  | "note"
  | "ai"
  | "confirm";

// Header (after headerKey: no "*", "▼" or "₹", lower case) -> column.
const COL_BY_HEADER: Record<string, Col> = {
  sr: "sr",
  "listing type": "listingType",
  sku: "sku",
  category: "category",
  fabric: "fabric",
  colour: "colour",
  color: "colour",
  mrp: "mrp",
  "discount %": "discountPct",
  "size range (including extra sizes)": "sizeRange",
  "size range": "sizeRange",
  "extra charge for sizes": "bigSizes",
  "extra %": "bigPct",
  extra: "bigRs", // "Extra ₹"
  "dispatch days": "dispatchDays",
  "when sold out": "soldOut",
  "extra when made to order": "soldOutRs",
  "extra days when made to order": "soldOutDays",
  "photos & video": "photos",
  "customisation charge %": "customisationPct",
  "customisation extra days": "customisationDays",
  "pack contains": "pack",
  pieces: "pieces",
  "return & refund": "returnable",
  cod: "cod",
  blouse: "blouse",
  lining: "lining",
  "model height & size worn": "model",
  "wash care": "wash",
  work: "work",
  occasion: "occasion",
  "product name": "name",
  description: "description",
  "note to allboutiqs": "note",
  "ai in photos": "ai",
  "i confirm": "confirm",
};

// "Customisation ▼ (own measurements & specific parts)".
export const colForHeader = (key: string): Col | undefined =>
  COL_BY_HEADER[key] ?? (/^customisation\b/.test(key) ? "customisation" : undefined);

const COL_LABEL: Record<Col, string> = {
  sr: "Sr",
  listingType: "Listing type",
  sku: "SKU",
  category: "Category",
  fabric: "Fabric",
  colour: "Colour",
  mrp: "MRP ₹",
  discountPct: "Discount %",
  sizeRange: "Size range",
  bigSizes: "Extra charge for sizes",
  bigPct: "Extra %",
  bigRs: "Extra ₹",
  dispatchDays: "Dispatch days",
  soldOut: "When sold out",
  soldOutRs: "Extra ₹ when made to order",
  soldOutDays: "Extra days when made to order",
  photos: "Photos & video",
  customisation: "Customisation",
  customisationPct: "Customisation charge %",
  customisationDays: "Customisation extra days",
  pack: "Pack contains",
  pieces: "Pieces",
  returnable: "Return & refund",
  cod: "COD",
  blouse: "Blouse",
  lining: "Lining",
  model: "Model height & size worn",
  wash: "Wash care",
  work: "Work",
  occasion: "Occasion",
  name: "Product name",
  description: "Description",
  note: "Note to AllBoutiqs",
  ai: "AI in photos",
  confirm: "I confirm",
};

// The sheet's own working-out (grey "AUTOMATIC" boxes; v11's too) - never
// product data.
export const AUTOMATIC_HEADERS = new Set([
  "hsn",
  "courier",
  "courier (free delivery)",
  "discount",
  "selling price (after discount)",
  "gst %",
  "gst",
  "product value (incl. courier, without gst)",
  "before gst",
  "customer",
  "shows on website as",
  "status",
  "image / video folder name",
]);

const REQUIRED_COLS: Col[] = ["sr", "listingType", "sku", "category", "fabric", "mrp", "dispatchDays", "description"];

const SIZE_BY_HEADER: Record<string, string> = {
  xs: "XS",
  s: "S",
  m: "M",
  l: "L",
  xl: "XL",
  xxl: "XXL",
  "3xl": "3XL",
  "4xl": "4XL",
  "5xl": "5XL",
  "6xl": "6XL",
  "free size": FREE_SIZE,
};

// Saved as "Product details" rows (label = the sheet's header), in this order.
const DETAIL_COLS: Col[] = ["fabric", "pack", "pieces", "blouse", "lining", "model", "wash", "work", "occasion"];

// One value for the whole product: a colour row leaves them empty (= the
// product's row) or repeats them - it can only change SKU, colour, sizes /
// stock and price.
const PRODUCT_LEVEL: Col[] = [
  "category",
  "fabric",
  "dispatchDays",
  "soldOut",
  "soldOutRs",
  "soldOutDays",
  "customisation",
  "customisationPct",
  "customisationDays",
  "pack",
  "pieces",
  "returnable",
  "cod",
  "blouse",
  "lining",
  "model",
  "wash",
  "work",
  "occasion",
  "name",
  "description",
  "ai",
];
const READY_TO_SHIP_ONLY = new Set<Col>(["soldOut", "soldOutRs", "soldOutDays"]);
// The boxes whose ▼ list ends in "✎ Other – type your own in this box".
const OTHER_PICK_COLS: Col[] = ["category", "fabric", "colour", "sizeRange", "pack", "lining", "model", "wash", "work", "occasion"];
const OTHER_PICK_RE = /^✎?\s*other\s*[–—-]\s*type your own/i;

export interface ListingV12Context {
  categories: { id: string; name: string }[];
  // The category's GST rule (null = no HSN code yet: no GST, as the database).
  gstRuleFor: (categoryId: string) => GstRule | null;
  // SKUs this boutique already uses (products and variants), lower case.
  existingSkus: Set<string>;
  vendorId: string;
  approvalStatus?: string;
}

interface Row {
  rowNumber: number;
  cells: Map<Col, CellValue>;
  sizes: { size: string; cell: CellValue }[];
}

export interface Columns {
  cols: Partial<Record<Col, number>>;
  sizes: { col: number; size: string }[];
}

// The sheet's row-1 settings for every product.
interface TopSettings {
  cod: string;
  returnable: string;
  ai: string;
  confirmAll: string;
  ownDrive: string;
}

// The category table in the hidden Lists tab (Category, Courier ₹, ...,
// Pack contains, Size range, Pieces): what an empty box means.
interface CategoryDefaults {
  courier: number | null;
  pack: string;
  sizeRange: string;
  pieces: number | null;
}

const get = (row: Row, col: Col): CellValue => row.cells.get(col) ?? EMPTY;
const txt = (row: Row, col: Col) => oneLine(get(row, col).text);

export function readColumns(ws: WorkSheet, headerRow: number): Columns {
  const { lastCol } = sheetEnd(ws);
  const found: Columns = { cols: {}, sizes: [] };
  for (let c = 0; c <= lastCol; c++) {
    const key = headerKey(readCell(ws, headerRow, c).text);
    if (!key) continue;
    const col = colForHeader(key);
    if (col) {
      if (found.cols[col] === undefined) found.cols[col] = c;
    } else if (SIZE_BY_HEADER[key]) {
      found.sizes.push({ col: c, size: SIZE_BY_HEADER[key] });
    }
  }
  return found;
}

export function isListingV12(workbook: WorkBook): boolean {
  const found = findListingSheet(workbook);
  if (!found) return false;
  const { cols } = readColumns(found.layout.ws, found.layout.headerRow);
  return cols.mrp !== undefined && cols.dispatchDays !== undefined;
}

function readTopSettings(ws: WorkSheet, headerRow: number): TopSettings {
  const { lastCol } = sheetEnd(ws);
  // The value is the next filled box to the right of the label (a label ends
  // with ":" - reaching the next one means this one is empty).
  const find = (label: RegExp): string => {
    for (let r = 0; r < headerRow; r++) {
      for (let c = 0; c <= lastCol; c++) {
        if (!label.test(readCell(ws, r, c).text)) continue;
        for (let cc = c + 1; cc <= lastCol; cc++) {
          const next = oneLine(readCell(ws, r, cc).text);
          if (next) return next.endsWith(":") ? "" : next;
        }
        return "";
      }
    }
    return "";
  };
  return {
    cod: find(/^cod\b.*all products/i),
    returnable: find(/^return.*all products/i),
    ai: find(/^ai in photos.*all products/i),
    confirmAll: find(/^i confirm all/i),
    ownDrive: find(/^my own drive link/i),
  };
}

function readCategoryDefaults(workbook: WorkBook, listingSheet: string): Map<string, CategoryDefaults> {
  const table = new Map<string, CategoryDefaults>();
  for (const name of workbook.SheetNames) {
    if (name === listingSheet) continue;
    const ws = workbook.Sheets[name];
    const { lastRow, lastCol } = sheetEnd(ws);
    for (let c = 0; c <= lastCol; c++) {
      if (headerKey(readCell(ws, 0, c).text) !== "category") continue;
      const colOf = (key: string) => {
        for (let cc = c + 1; cc <= Math.min(lastCol, c + 12); cc++) {
          if (headerKey(readCell(ws, 0, cc).text) === key) return cc;
        }
        return -1;
      };
      const courier = colOf("courier");
      const pack = colOf("pack contains");
      const sizeRange = colOf("size range");
      const pieces = colOf("pieces");
      if (pack < 0 && sizeRange < 0) continue;
      const at = (r: number, cc: number) => (cc < 0 ? EMPTY : readCell(ws, r, cc));
      const num = (cell: CellValue) => (typeof cell.raw === "number" ? cell.raw : null);
      for (let r = 1; r <= lastRow; r++) {
        const category = readCell(ws, r, c).text;
        if (!category) break;
        table.set(nameKey(category), {
          courier: num(at(r, courier)),
          pack: oneLine(at(r, pack).text),
          sizeRange: oneLine(at(r, sizeRange).text),
          pieces: num(at(r, pieces)),
        });
      }
      return table;
    }
  }
  return table;
}

// "10", 10, or a box Excel turned into a percentage (0.1 shown as "10%").
function parsePercent(cell: CellValue): Parsed<number> {
  if (!cell.text) return { value: null };
  if (typeof cell.raw === "number") return { value: /%$/.test(cell.text) ? Math.round(cell.raw * 10000) / 100 : cell.raw };
  return parseNumber({ raw: cell.raw, text: cell.text.replace(/%/g, "") });
}

const parsedValue = <T,>(p: Parsed<T>): T | null => ("value" in p ? p.value : null);

// Customisation charge %: only the sheet's ▼ list (client, 17 Dec 2026) -
// any other number, or text, stops the row with this message.
const PCT_CHOICES = `${CUSTOMISATION_PCTS.slice(0, -1).join(", ")} or ${CUSTOMISATION_PCTS[CUSTOMISATION_PCTS.length - 1]}`;
function customisationPctOf(cell: CellValue): { value: number | null } | { error: string } {
  if (!cell.text) return { value: null };
  const parsed = parsePercent(cell);
  const value = parsedValue(parsed);
  if ("error" in parsed || value === null || !(CUSTOMISATION_PCTS as readonly number[]).includes(value)) {
    return { error: `Customisation charge % "${oneLine(cell.text)}" is not allowed - use only ${PCT_CHOICES} (pick from the ▼ list)` };
  }
  return { value };
}

function sizeIndex(text: string): number {
  const t = text.trim().toUpperCase().replace(/\s+/g, "");
  return SIZE_ORDER.indexOf(t === "2XL" ? "XXL" : t === "XXXL" ? "3XL" : t);
}

// "XXL to 3XL" / "XL only" -> the sizes' positions.
function parseBigSizes(text: string): { from: number; to: number } | null {
  const t = oneLine(text);
  const range = t.match(/^(.+?)\s+to\s+(.+)$/i);
  const from = sizeIndex(range ? range[1] : t.replace(/\s+only$/i, ""));
  const to = range ? sizeIndex(range[2]) : from;
  return from >= 0 && to >= from ? { from, to } : null;
}

// Pieces in "Lehenga, blouse, 2 dupattas" = 4 (the sheet's own count).
function packPieces(pack: string): number {
  return pack
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)
    .reduce((n, part) => {
      const lead = part.match(/^(\d+)\s/);
      return n + (lead ? Number(lead[1]) : 1);
    }, 0);
}

const yesNo = (text: string): boolean | undefined =>
  /^(yes|y)$/i.test(text) ? true : /^(no|n)$/i.test(text) ? false : undefined;

function gapMessage(rule: GstRule | null, price: number): string {
  const base = `${formatINR(price)} can't be a price`;
  if (!rule || rule.price_limit == null || rule.gst_rate_above_limit == null) return `${base} - change the MRP or discount`;
  const limit = Number(rule.price_limit);
  const upTo = Math.floor(limit * (1 + Number(rule.gst_rate) / 100));
  const from = Math.floor(limit * (1 + Number(rule.gst_rate_above_limit) / 100)) + 1;
  return `${base}: GST is ${Number(rule.gst_rate)}% up to ${formatINR(upTo)} and ${Number(rule.gst_rate_above_limit)}% from ${formatINR(from)}, so a price in between doesn't work - change the MRP or discount`;
}

type SrInfo =
  | { kind: "main"; key: string }
  | { kind: "colour"; key: string; mainKey: string }
  | { kind: "bad" };

function srInfo(sr: string): SrInfo {
  if (MAIN_SR_RE.test(sr)) return { kind: "main", key: String(Number(sr)) };
  const colour = sr.match(COLOUR_SR_RE);
  if (colour) {
    const mainKey = String(Number(colour[1]));
    return { kind: "colour", key: `${mainKey}${colour[2].toUpperCase()}`, mainKey };
  }
  return { kind: "bad" };
}

export function parseListingV12(workbook: WorkBook, ctx: ListingV12Context): ListingParseResult {
  const fileError = (message: string): ListingParseResult => ({
    products: [],
    errors: [{ rowNumber: 0, sr: "", sku: "", message }],
    rowsRead: 0,
  });

  const found = findListingSheet(workbook);
  if (!found) return fileError("This is not the AllBoutiqs product listing sheet - no header row with Sr, SKU and Category was found.");
  const { ws, headerRow, firstDataRow, lastRow } = found.layout;
  const columns = readColumns(ws, headerRow);
  const missing = REQUIRED_COLS.filter((c) => columns.cols[c] === undefined);
  if (missing.length) {
    return fileError(`These columns are missing from the sheet: ${missing.map((c) => COL_LABEL[c]).join(", ")}.`);
  }

  const top = readTopSettings(ws, headerRow);
  const defaults = readCategoryDefaults(workbook, found.name);
  const categoryByName = new Map(ctx.categories.map((c) => [nameKey(c.name), c]));
  const errors: ListingRowError[] = [];
  const products: ListingProduct[] = [];

  // --- Read the rows: a row is used once it has a Sr or a SKU (the sheet's rule) ---
  // A Sr starting with "Ex" (EX 1, Ex 1A) is an example row: skipped
  // wherever it is, even copied below the START line (client, 17 Dec 2026).
  const rows: Row[] = [];
  for (let r = firstDataRow; r <= lastRow; r++) {
    const cells = new Map<Col, CellValue>();
    for (const [col, c] of Object.entries(columns.cols) as [Col, number][]) cells.set(col, readCell(ws, r, c));
    const row: Row = { rowNumber: r + 1, cells, sizes: columns.sizes.map((s) => ({ size: s.size, cell: readCell(ws, r, s.col) })) };
    if (EXAMPLE_SR_RE.test(txt(row, "sr"))) continue;
    if (txt(row, "sr") || txt(row, "sku")) {
      rows.push(row);
      continue;
    }
    // Boxes that fill themselves (Pack contains, AI, I confirm) don't count.
    const typed =
      [...cells.entries()].some(([col, v]) => v.text && col !== "pack" && col !== "ai" && col !== "confirm") ||
      row.sizes.some((s) => s.cell.text);
    if (typed) {
      errors.push({
        rowNumber: row.rowNumber,
        sr: "",
        sku: "",
        message: "Sr and SKU are empty, so this row is not read - fill them in, or clear the row",
      });
    }
  }

  const rowError = (row: Row, message: string): ListingRowError => ({
    rowNumber: row.rowNumber,
    sr: txt(row, "sr"),
    sku: txt(row, "sku"),
    message,
  });

  // Sr and SKU used twice (anywhere in the sheet).
  const srRows = new Map<string, number[]>();
  const skuRows = new Map<string, number[]>();
  const infoByRow = new Map<Row, SrInfo>();
  for (const row of rows) {
    const sr = txt(row, "sr");
    if (sr) {
      const info = srInfo(sr);
      infoByRow.set(row, info);
      if (info.kind !== "bad") srRows.set(info.key, [...(srRows.get(info.key) ?? []), row.rowNumber]);
    }
    const sku = skuKey(txt(row, "sku"));
    if (sku) skuRows.set(sku, [...(skuRows.get(sku) ?? []), row.rowNumber]);
  }

  // Products in sheet order; each colour row joins its product by number.
  const mains = new Map<string, Row>();
  const blocks: Row[][] = [];
  for (const row of rows) {
    const info = infoByRow.get(row);
    if (info?.kind === "main" && !mains.has(info.key)) {
      mains.set(info.key, row);
      blocks.push([row]);
    }
  }
  for (const row of rows) {
    const info = infoByRow.get(row);
    const sr = txt(row, "sr");
    if (!info) {
      errors.push(rowError(row, "Sr is empty - write 1, 2, 3... for a new product, or 2A, 2B... for another colour of product 2"));
    } else if (info.kind === "bad") {
      errors.push(rowError(row, `Sr "${sr}" is not understood - use 1, 2, 3... for a new product and 2A, 2B... for its other colours`));
    } else if (info.kind === "main") {
      if (mains.get(info.key) !== row) blocks.push([row]); // a repeated number: its own product, refused below
    } else {
      const main = mains.get(info.mainKey);
      if (main) blocks.find((b) => b[0] === main)!.push(row);
      else errors.push(rowError(row, `Sr ${sr} is a colour of product ${info.mainKey}, but no row has Sr ${info.mainKey} - fill the product's own row first`));
    }
  }

  const madeSkus = new Set<string>();

  for (const block of blocks) {
    const main = block[0];
    const mainSr = txt(main, "sr");
    const problems = new Map<Row, string[]>();
    const problem = (row: Row, message: string) => problems.set(row, [...(problems.get(row) ?? []), message]);

    for (const row of block) {
      const info = infoByRow.get(row);
      const same = info && info.kind !== "bad" ? (srRows.get(info.key) ?? []).filter((n) => n !== row.rowNumber) : [];
      if (same.length) problem(row, `Sr ${txt(row, "sr")} is also used in row ${same.join(", ")} - every row needs its own Sr`);
      for (const col of OTHER_PICK_COLS) {
        if (OTHER_PICK_RE.test(txt(row, col))) problem(row, `${COL_LABEL[col]} is "✎ Other" - type your own value in that box`);
      }
    }

    // --- The product (its main row) ---
    const typeParsed = parseListingType(get(main, "listingType"));
    if ("error" in typeParsed) problem(main, typeParsed.error);
    const listingType: ListingType | null = parsedValue(typeParsed);

    const categoryText = txt(main, "category");
    const category = categoryText ? categoryByName.get(nameKey(categoryText)) : undefined;
    if (!categoryText) problem(main, "Category is empty");
    else if (!category && !OTHER_PICK_RE.test(categoryText)) {
      problem(main, `Category "${categoryText}" is not an AllBoutiqs category - pick one from the ▼ list (or ask AllBoutiqs to add it first)`);
    }
    const categoryDefaults = defaults.get(nameKey(categoryText));

    const fabric = txt(main, "fabric");
    if (!fabric) problem(main, "Fabric is empty");

    let prepDays: number | null = null;
    const days = parseNumber(get(main, "dispatchDays"));
    if ("error" in days) problem(main, `Dispatch days: ${days.error}`);
    else if (days.value === null) problem(main, "Dispatch days is empty - the days until it is ready for courier pickup");
    else if (!Number.isInteger(days.value) || days.value < 0 || days.value > 90) {
      problem(main, `Dispatch days must be a whole number of days from 0 to 90 (found "${txt(main, "dispatchDays")}")`);
    } else if (listingType === "mto" && days.value < 1) {
      problem(main, "Dispatch days for Made to Order must be 1 to 90 - the days to make and pack it");
    } else prepDays = days.value;

    const mrpParsed = parseNumber(get(main, "mrp"));
    const mainMrp = parsedValue(mrpParsed);
    if ("error" in mrpParsed) problem(main, `MRP ₹: ${mrpParsed.error}`);
    else if (mainMrp === null) problem(main, "MRP ₹ is empty");
    else if (mainMrp <= 0) problem(main, "MRP ₹ must be more than 0");

    const discParsed = parsePercent(get(main, "discountPct"));
    const mainDisc = parsedValue(discParsed) ?? 0;
    if ("error" in discParsed) problem(main, `Discount %: ${discParsed.error}`);
    else if (mainDisc < 0 || mainDisc >= 100) problem(main, `Discount % must be from 0 to 99 (found "${txt(main, "discountPct")}")`);

    const description = get(main, "description").text;
    if (!description) problem(main, "Description is empty - write 2 to 4 lines about the product");

    // AI in photos: the row's own answer, else the one for all products (row 1).
    const aiCell = get(main, "ai").text ? get(main, "ai") : { raw: top.ai, text: top.ai };
    const ai = parseAi(aiCell);
    const aiStatus = parsedValue(ai);
    if ("error" in ai) problem(main, ai.error);
    else if (aiStatus === null) problem(main, 'AI in photos is empty - pick it on the row, or once for all products in row 1');
    else if (aiStatus === "fully_ai") problem(main, AI_MADE_ROW);

    // Customisation (own measurements / a part changed): Yes or empty.
    let customisable = false;
    let customisationPct: number | null = null;
    let customisationDays: number | null = null;
    const customText = txt(main, "customisation");
    if (customText) {
      const yes = yesNo(customText);
      if (yes === undefined) problem(main, `Customisation must be Yes or empty (found "${customText}")`);
      else customisable = yes;
    }
    // Customisation charge % on any row of the product: a number not on
    // the list is stopped, Customisation Yes or not.
    const pctNotAllowed = new Set<Row>();
    for (const row of block) {
      const pct = customisationPctOf(get(row, "customisationPct"));
      if ("error" in pct) {
        pctNotAllowed.add(row);
        problem(row, pct.error);
      }
    }
    if (customisable) {
      const pct = customisationPctOf(get(main, "customisationPct"));
      if ("value" in pct) {
        if (pct.value === null) problem(main, "Customisation charge % is empty (Customisation is Yes)");
        else customisationPct = pct.value;
      }
      const extra = parseNumber(get(main, "customisationDays"));
      const extraValue = parsedValue(extra);
      if ("error" in extra || extraValue === null) problem(main, "Customisation extra days is empty (Customisation is Yes)");
      else if (!Number.isInteger(extraValue) || extraValue < 0 || extraValue > 60) {
        problem(main, `Customisation extra days must be a whole number from 0 to 60 (found "${txt(main, "customisationDays")}")`);
      } else customisationDays = extraValue;
    }

    // When a size sells out (Ready to Ship only): Make to order or Hide that
    // size; empty = the size shows as sold out. Made to Order (client, 17 Dec
    // 2026) is made after the order, so it never sells out: its When sold
    // out, Extra ₹ and Extra days boxes are grey in the sheet and not read -
    // the customer's days are its Dispatch days only.
    let soldOut: Pick<ProductFormData, "sold_out_action" | "sold_out_extra_amount" | "sold_out_extra_pct" | "sold_out_extra_days"> = {
      sold_out_action: null,
      sold_out_extra_amount: null,
      sold_out_extra_pct: null,
      sold_out_extra_days: null,
    };
    if (listingType === "rts") {
      const when = txt(main, "soldOut");
      const makes = /make|made|order/i.test(when);
      if (/hide/i.test(when)) soldOut = { ...soldOut, sold_out_action: "hide" };
      else if (makes) {
        const amount = parseNumber(get(main, "soldOutRs"));
        const amountValue = parsedValue(amount) ?? 0;
        const extraDays = parseNumber(get(main, "soldOutDays"));
        const extraDaysValue = parsedValue(extraDays);
        if ("error" in amount || !Number.isInteger(amountValue) || amountValue < 0 || amountValue > 50000) {
          problem(main, `Extra ₹ when made to order must be whole rupees from 0 to 50,000 (found "${txt(main, "soldOutRs")}")`);
        }
        if ("error" in extraDays || extraDaysValue === null) {
          problem(main, "Extra days when made to order is empty (When sold out is Make to order)");
        } else if (!Number.isInteger(extraDaysValue) || extraDaysValue < 1 || extraDaysValue > 90) {
          problem(main, `Extra days when made to order must be a whole number from 1 to 90 (found "${txt(main, "soldOutDays")}")`);
        }
        soldOut = {
          sold_out_action: "made_to_order",
          sold_out_extra_amount: amountValue,
          sold_out_extra_pct: null,
          sold_out_extra_days: extraDaysValue,
        };
      } else if (when) problem(main, `When sold out must be Make to order or Hide that size (found "${when}")`);
    }

    // Return & refund and COD: the row's own, else row 1's, else No; Made to
    // Order is always No.
    let returnable = false;
    let cod = false;
    if (listingType === "rts") {
      const ret = yesNo(txt(main, "returnable") || top.returnable || "No");
      const c = yesNo(txt(main, "cod") || top.cod || "No");
      if (ret === undefined) problem(main, `Return & refund must be Yes or No (found "${txt(main, "returnable") || top.returnable}")`);
      if (c === undefined) problem(main, `COD must be Yes or No (found "${txt(main, "cod") || top.cod}")`);
      returnable = ret ?? false;
      cod = c ?? false;
    } else if (listingType === "mto") {
      for (const row of block) {
        if (yesNo(txt(row, "returnable")) || yesNo(txt(row, "cod"))) problem(row, "Made to Order: Return & refund and COD must be No");
      }
    }

    // Pack contains and Pieces: empty = the category's.
    const pack = txt(main, "pack") || categoryDefaults?.pack || "";
    const piecesParsed = parseNumber(get(main, "pieces"));
    const pieces = parsedValue(piecesParsed) ?? categoryDefaults?.pieces ?? null;
    if ("error" in piecesParsed || (pieces !== null && (!Number.isInteger(pieces) || pieces < 1))) {
      problem(main, `Pieces must be a whole number, 1 or more (found "${txt(main, "pieces")}")`);
    } else if (pack && !OTHER_PICK_RE.test(pack) && pieces !== null && packPieces(pack) !== pieces) {
      problem(main, `Pieces (${pieces}) and Pack contains ("${pack}" = ${packPieces(pack)}) do not match`);
    }

    // Extra charge for bigger sizes - on the main row both or neither.
    const mainBigPct = parsePercent(get(main, "bigPct"));
    const mainBigRs = parseNumber(get(main, "bigRs"));
    if (!txt(main, "bigSizes") && (get(main, "bigPct").text || get(main, "bigRs").text)) {
      problem(main, "Extra charge for bigger sizes: pick the sizes (e.g. XXL to 3XL)");
    }
    if (txt(main, "bigSizes") && !get(main, "bigPct").text && !get(main, "bigRs").text) {
      problem(main, "Extra charge for bigger sizes: fill Extra % or Extra ₹");
    }

    // What the product's row means for a box a colour row repeats (an empty
    // box there = row 1's setting or the category's).
    const mainEffective = (col: Col): string => {
      if (col === "returnable") return txt(main, col) || top.returnable || "No";
      if (col === "cod") return txt(main, col) || top.cod || "No";
      if (col === "ai") return txt(main, col) || top.ai;
      if (col === "pack") return pack;
      if (col === "pieces") return pieces !== null ? String(pieces) : "";
      return txt(main, col);
    };

    // --- Every row: SKU, colour, photos, sizes, price, confirmation ---
    const multiColour = block.length > 1;
    const seenColours = new Map<string, number>();
    const planned: {
      row: Row;
      sku: string;
      colour: string;
      selling: number | null;
      big: { from: number; to: number; pct: number | null; rs: number | null } | null;
      sizes: { size: string; stock: number }[];
    }[] = [];

    for (const row of block) {
      const isMain = row === main;
      const sr = txt(row, "sr");

      if (!isMain) {
        const rowType = parseListingType(get(row, "listingType"));
        if ("error" in rowType) problem(row, rowType.error);
        else if (listingType && rowType.value !== listingType) {
          problem(row, `Listing type must be the same as product ${mainSr}'s row ${main.rowNumber} (${txt(main, "listingType")})`);
        }
        const rowAi = parseAi(get(row, "ai"));
        if ("error" in rowAi) problem(row, rowAi.error);
        else if (rowAi.value === "fully_ai") problem(row, AI_MADE_ROW);
        for (const col of PRODUCT_LEVEL) {
          if (READY_TO_SHIP_ONLY.has(col) && listingType !== "rts") continue;
          if (col === "customisationPct" && pctNotAllowed.has(row)) continue; // its own message above
          if (col === "ai" && "value" in rowAi && rowAi.value === "fully_ai") continue;
          const mine = txt(row, col);
          if (mine && mine.toLowerCase() !== mainEffective(col).toLowerCase()) {
            problem(
              row,
              `${COL_LABEL[col]} is different from product ${mainSr}'s row ${main.rowNumber} - a colour row can only change SKU, Colour, stock, sizes and price; leave it empty`,
            );
          }
        }
      }

      const sku = txt(row, "sku");
      if (!sku) problem(row, "SKU is empty");
      else {
        const others = (skuRows.get(skuKey(sku)) ?? []).filter((n) => n !== row.rowNumber);
        if (others.length) problem(row, `SKU ${sku} is also used in row ${others.join(", ")} - every row needs its own SKU`);
        if (ctx.existingSkus.has(skuKey(sku))) problem(row, `SKU ${sku} already exists in this boutique's products (already uploaded?)`);
      }

      const colour = txt(row, "colour");
      if (colour && !OTHER_PICK_RE.test(colour)) {
        const first = seenColours.get(colour.toLowerCase());
        if (first !== undefined) problem(row, `Colour ${colour} is already used in this product (row ${first})`);
        else seenColours.set(colour.toLowerCase(), row.rowNumber);
      } else if (!colour && multiColour) {
        problem(row, `Colour is empty - product ${mainSr} has more than one colour row, so every row needs its colour`);
      }

      const photos = txt(row, "photos");
      if (!photos) problem(row, "Photos & video is empty - pick where the photos are");
      else if (/own drive/i.test(photos) && !top.ownDrive) problem(row, 'Photos are in your own Drive, but "My own Drive link" at the top is empty');
      else if (/another way/i.test(photos)) {
        problem(row, 'Photos "Sent another way" is no longer an option - upload them to your AllBoutiqs folder or your own Drive and pick that');
      }

      if (!get(row, "confirm").text && !top.confirmAll) {
        problem(row, '"I confirm" is not picked - pick it on the row, or "I confirm all products" at the top');
      }

      // Price: the row's own MRP / discount, else the product's.
      let selling: number | null = null;
      if (isMain) {
        if (mainMrp !== null && mainMrp > 0 && mainDisc >= 0 && mainDisc < 100) selling = mainMrp - Math.round((mainMrp * mainDisc) / 100);
      } else {
        const ownMrp = parseNumber(get(row, "mrp"));
        const ownDisc = parsePercent(get(row, "discountPct"));
        if ("error" in ownMrp) problem(row, `MRP ₹: ${ownMrp.error}`);
        if ("error" in ownDisc) problem(row, `Discount %: ${ownDisc.error}`);
        const mrp = parsedValue(ownMrp) ?? mainMrp;
        const disc = parsedValue(ownDisc) ?? mainDisc;
        if (mrp !== null && mrp <= 0) problem(row, "MRP ₹ must be more than 0");
        else if (disc < 0 || disc >= 100) problem(row, `Discount % must be from 0 to 99 (found "${txt(row, "discountPct")}")`);
        else if (mrp !== null) selling = mrp - Math.round((mrp * disc) / 100);
      }

      // Extra charge for bigger sizes: the row's own boxes, else the product's.
      const bigText = txt(row, "bigSizes") || txt(main, "bigSizes");
      const ownPct = parsePercent(get(row, "bigPct"));
      const ownRs = parseNumber(get(row, "bigRs"));
      if ("error" in ownPct) problem(row, `Extra %: ${ownPct.error}`);
      if ("error" in ownRs) problem(row, `Extra ₹: ${ownRs.error}`);
      if (get(row, "bigPct").text && get(row, "bigRs").text) problem(row, "Extra charge for bigger sizes: fill only one - Extra % or Extra ₹");
      const bigPct = parsedValue(ownPct) ?? (isMain ? null : parsedValue(mainBigPct));
      const bigRs = parsedValue(ownRs) ?? (isMain ? null : parsedValue(mainBigRs));
      let big: (typeof planned)[number]["big"] = null;
      if (bigText) {
        const range = parseBigSizes(bigText);
        if (!range) problem(row, `Extra charge for sizes "${bigText}" is not understood - pick from the ▼ list (e.g. XL to 3XL)`);
        else if ((bigPct !== null && (bigPct <= 0 || bigPct > 100)) || (bigRs !== null && (bigRs <= 0 || !Number.isInteger(bigRs)))) {
          problem(row, "Extra % must be more than 0 and up to 100; Extra ₹ must be whole rupees, more than 0");
        } else if (bigPct !== null || bigRs !== null) {
          big = { ...range, pct: bigRs !== null ? null : bigPct, rs: bigRs };
        }
      }

      const sizes: { size: string; stock: number }[] = [];
      if (listingType === "rts") {
        let badStock = false;
        const zeroSizes: string[] = []; // a 0 typed in the size box
        for (const s of row.sizes) {
          if (!s.cell.text) continue;
          const n = parseNumber(s.cell);
          if ("error" in n || n.value === null || !Number.isInteger(n.value) || n.value < 0) {
            problem(row, `Stock for size ${s.size} must be a whole number, 0 or more (found "${oneLine(s.cell.text)}")`);
            badStock = true;
          } else if (n.value > 0) sizes.push({ size: s.size, stock: n.value });
          else zeroSizes.push(s.size);
        }
        if (!sizes.length && !badStock) problem(row, "Ready to Ship needs stock in at least one size");
        if (sizes.some((s) => s.size === FREE_SIZE) && sizes.length > 1) problem(row, "Free Size and other sizes can't both have stock in one row");
        // FINAL v22 (client, 17 Dec 2026): the range may hold a size with no
        // stock (XXL to 4XL with 3XL at 0) - that size is simply not listed
        // and the others in the range cost more. Only a range with no stock
        // in any of its sizes is a mistake.
        if (big && !SIZE_ORDER.slice(big.from, big.to + 1).some((size) => sizes.some((s) => s.size === size))) {
          problem(row, "Extra charge for sizes: none of these sizes has stock - add stock or change Extra charge for sizes");
        }
        // When sold out = Make to order (client, 17 Dec 2026): a size typed
        // as 0 is listed at stock 0, so the customer can order it made to
        // order (its extra ₹ and days; inside an Extra charge range it costs
        // more too). An empty box, Hide that size or an empty When sold out:
        // the size is not listed, as before. Free Size never mixes with the
        // other sizes.
        if (soldOut.sold_out_action === "made_to_order" && sizes.length && !sizes.some((s) => s.size === FREE_SIZE)) {
          for (const size of zeroSizes) if (size !== FREE_SIZE) sizes.push({ size, stock: 0 });
        }
      } else if (listingType === "mto") {
        // Size range: the row's own, else the product's, else the category's.
        const rangeText = txt(row, "sizeRange") || txt(main, "sizeRange") || categoryDefaults?.sizeRange || "";
        // No stock (client, 17 Dec 2026): the size boxes are grey for Made
        // to Order and are not read.
        if (rangeText && !OTHER_PICK_RE.test(rangeText) && !/^custom fit/i.test(rangeText)) {
          const expanded = expandSizeRange(rangeText);
          if (!expanded) problem(row, `Size range "${rangeText}" is not understood - use e.g. "XS to XXL" or "Free Size"`);
          else sizes.push(...expanded.map((size) => ({ size, stock: 0 })));
        }
        if (big && SIZE_ORDER.slice(big.from, big.to + 1).some((size) => !sizes.some((s) => s.size === size))) {
          problem(row, "Extra charge size is not in your Size range - change Size range or Extra charge for sizes");
        }
      }

      planned.push({ row, sku, colour, selling, big, sizes });
    }

    // --- Prices: the Product Value the database turns back into each price ---
    const rule = category ? ctx.gstRuleFor(category.id) : null;
    const valueOf = (row: Row, price: number, what: string): number | null => {
      const v = valueForCustomerPrice(rule, price);
      if (!v) problem(row, `${what}: ${gapMessage(rule, price)}`);
      return v?.value ?? null;
    };
    const sizePrice = (p: (typeof planned)[number], size: string): number => {
      const i = SIZE_ORDER.indexOf(size);
      if (!p.big || p.selling === null || i < p.big.from || i > p.big.to) return p.selling ?? 0;
      return p.selling + (p.big.rs ?? Math.round((p.selling * (p.big.pct ?? 0)) / 100));
    };
    const rowValue = new Map<Row, number>();
    const sizeValue = new Map<string, number>(); // `${rowNumber}|${size}`
    let compareAtValue: number | null = null;
    if (category) {
      for (const p of planned) {
        if (p.selling === null) continue;
        const value = valueOf(p.row, p.selling, "Selling price");
        if (value === null) continue;
        rowValue.set(p.row, value);
        const courier = categoryDefaults?.courier;
        if (courier != null && value <= courier) {
          problem(p.row, `Price too low - without GST it is ${formatINR(value)}, not more than the courier ${formatINR(courier)}`);
        }
        for (const s of p.sizes) {
          const price = sizePrice(p, s.size);
          if (price === p.selling) continue;
          const v = valueOf(p.row, price, `Size ${s.size} with the extra charge`);
          if (v !== null) sizeValue.set(`${p.row.rowNumber}|${s.size}`, v);
        }
      }
      if (mainDisc > 0 && mainMrp !== null && mainMrp > 0) compareAtValue = valueOf(main, mainMrp, "MRP");
    }

    // --- Variant SKUs: <row SKU>-<size> (EX-0981-M); a colour without sizes
    // keeps the row's SKU, except the product's own SKU, which a variant may
    // not share: <SKU>-<colour> (as v11, listingSheetImport.ts).
    const variantSku = (sku: string, part: string) => `${sku}-${part.replace(/\s+/g, "").toUpperCase()}`;
    const productSkuKey = skuKey(txt(main, "sku"));
    const colourOnlySku = (p: { sku: string; colour: string }) =>
      skuKey(p.sku) === productSkuKey ? variantSku(p.sku, p.colour) : p.sku;
    for (const p of planned) {
      if (!p.sku) continue;
      for (const s of p.sizes) {
        const made = variantSku(p.sku, s.size);
        const key = skuKey(made);
        if (ctx.existingSkus.has(key) || madeSkus.has(key) || (skuRows.has(key) && key !== skuKey(p.sku))) {
          problem(p.row, `SKU ${made} (made for size ${s.size}) is already used - change this row's SKU`);
        }
      }
      if (p.sizes.length === 0 && p.colour && skuKey(p.sku) === productSkuKey) {
        const key = skuKey(colourOnlySku(p));
        if (ctx.existingSkus.has(key) || madeSkus.has(key) || skuRows.has(key)) {
          problem(p.row, `SKU ${colourOnlySku(p)} (made for colour ${p.colour}) is already used - change this row's SKU`);
        }
      }
    }

    if (problems.size > 0) {
      const firstBad = block.find((r) => problems.has(r))!;
      for (const row of block) {
        const own = problems.get(row);
        errors.push(
          rowError(
            row,
            own
              ? own.join("; ")
              : `Not uploaded - row ${firstBad.rowNumber} of the same product (Sr ${mainSr}) has a problem; fix it and upload this product again`,
          ),
        );
      }
      continue;
    }

    // --- Build it (no problems: category, prices and listing type are set) ---
    const variants: ProductVariant[] = [];
    for (const p of planned) {
      const value = rowValue.get(p.row)!;
      if (p.sizes.length === 0) {
        if (!p.colour) continue; // one row, no colour, no sizes (Custom fit only): the product itself
        const sku = colourOnlySku(p);
        madeSkus.add(skuKey(sku));
        variants.push({
          id: uuid(),
          name: p.colour,
          price: 0,
          product_value: value,
          sku,
          stock: 0,
          options: { Color: p.colour },
          image_url: null,
          images: [],
        });
        continue;
      }
      const ordered = [...p.sizes].sort((a, b) => SIZE_ORDER.indexOf(a.size) - SIZE_ORDER.indexOf(b.size));
      for (const s of ordered) {
        const sku = variantSku(p.sku, s.size);
        madeSkus.add(skuKey(sku));
        variants.push({
          id: uuid(),
          name: p.colour ? `${s.size} / ${p.colour}` : s.size,
          price: 0,
          product_value: sizeValue.get(`${p.row.rowNumber}|${s.size}`) ?? value,
          sku,
          stock: s.stock,
          options: p.colour ? { Size: s.size, Color: p.colour } : { Size: s.size },
          image_url: null,
          images: [],
        });
      }
    }

    const finalText: Partial<Record<Col, string>> = {
      pack,
      pieces: pieces !== null ? String(pieces) : "",
    };
    const specifications: ProductSpecification[] = [];
    for (const col of DETAIL_COLS) {
      const value = finalText[col] ?? txt(main, col);
      if (value) specifications.push({ label: COL_LABEL[col], value });
    }

    const typedName = txt(main, "name");
    const formData: ProductFormData = {
      name: titleCase(typedName || `${fabric} ${category!.name}`),
      description,
      category_id: category!.id,
      product_value: rowValue.get(main)!,
      compare_at_value: compareAtValue,
      sku: txt(main, "sku"),
      stock_quantity: 0,
      is_active: true,
      specifications,
      country_of_origin: "India",
      net_quantity: "1 N",
      is_returnable: returnable,
      cod_available: cod,
      prep_days: prepDays,
      made_to_order: listingType === "mto",
      ...soldOut,
      // "No AI" is saved. The two AI options need an original photo, which
      // a sheet can't carry (products_ai_original_photo_required): left
      // undeclared, the product form asks for both when it's next saved.
      ...(aiStatus === "none" ? { ai_content_status: "none" as const } : {}),
      customisable,
      customisation_options: [],
      customisation_pct: customisable ? customisationPct : null,
      customisation_days: customisable ? customisationDays : null,
      vendor_id: ctx.vendorId,
      ...(ctx.approvalStatus ? { approval_status: ctx.approvalStatus } : {}),
    };

    products.push({
      sr: mainSr,
      sku: txt(main, "sku"),
      rowNumbers: block.map((r) => r.rowNumber),
      formData,
      variants,
    });
  }

  errors.sort((a, b) => a.rowNumber - b.rowNumber);
  return { products, errors, rowsRead: rows.length };
}
