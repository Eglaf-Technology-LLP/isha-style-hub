// The AllBoutiqs product listing sheet a boutique fills in (client's
// "AllBoutiqs V43 Product Listing Excel - FINAL v22", 17 Dec 2026; FINAL v12
// before it), kept as the client made it:
// its ▼ lists, colours, Status column and hidden helper tabs only survive in
// the original file - SheetJS can't write them, so boxes are filled by
// editing the sheet's XML inside the file. Read back by listingSheetV12.ts;
// products are written into it by listingSheetExport.ts.
import type { WorkBook } from "xlsx";
import { findListingSheet } from "@/lib/listingSheetImport";

export const LISTING_TEMPLATE_URL = "/templates/allboutiqs-product-listing-v22.xlsx";

// "Product Listing" is the template's first sheet.
const LISTING_SHEET_XML = "/xl/worksheets/sheet1.xml";
const WORKBOOK_XML = "/xl/workbook.xml";

export interface ListingBoutique {
  name?: string | null;
  code?: string | null;
}

// Values to write: Excel row number -> column letter -> value.
export type ListingCells = Map<number, Record<string, string | number>>;

const escapeXml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const colNumber = (letters: string) => [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);

function cellXml(ref: string, style: string, value: string | number): string {
  if (typeof value === "number") return `<c r="${ref}"${style}><v>${value}</v></c>`;
  return `<c r="${ref}"${style} t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
}

const CELL_RE = /<c r="([A-Z]+)(\d+)"([^>]*?)(?:\/>|>[\s\S]*?<\/c>)/g;
const styleOf = (attrs: string) => attrs.match(/ s="\d+"/)?.[0] ?? "";

// Writes values into one <row>, keeping each box's style; a box that holds a
// formula gets the value instead.
function fillRow(rowXml: string, rowNumber: number, values: Record<string, string | number>): string {
  const open = rowXml.match(/^<row[^>]*>/)![0];
  const cells = new Map<string, string>();
  for (const m of rowXml.matchAll(CELL_RE)) cells.set(m[1], m[0]);
  for (const [col, value] of Object.entries(values)) {
    if (value === "" || value === null || value === undefined) continue;
    const old = cells.get(col);
    const attrs = old?.match(/^<c r="[A-Z]+\d+"([^>]*?)(?:\/>|>)/)?.[1] ?? "";
    cells.set(col, cellXml(`${col}${rowNumber}`, styleOf(attrs), value));
  }
  const ordered = [...cells.entries()].sort((a, b) => colNumber(a[0]) - colNumber(b[0])).map(([, xml]) => xml);
  return `${open}${ordered.join("")}</row>`;
}

// A shared formula is written once (in its first box) and only pointed at
// from the boxes below; writing a value over that first box would break all
// the others. Each box gets its own copy instead (relative rows moved down).
function unshareFormulas(xml: string): string {
  const masters = new Map<string, { text: string; row: number }>();
  xml = xml.replace(
    /<c r="([A-Z]+)(\d+)"([^>]*)><f t="shared" ref="[^"]*" si="(\d+)">([\s\S]*?)<\/f>/g,
    (_all, col: string, row: string, attrs: string, si: string, text: string) => {
      masters.set(si, { text, row: Number(row) });
      return `<c r="${col}${row}"${attrs}><f>${text}</f>`;
    },
  );
  return xml.replace(
    /<c r="([A-Z]+)(\d+)"([^>]*)><f t="shared" si="(\d+)"\/>/g,
    (all, col: string, row: string, attrs: string, si: string) => {
      const master = masters.get(si);
      if (!master) return all;
      const shift = Number(row) - master.row;
      // A1-style references; a row with "$" in front stays put.
      const text = master.text.replace(
        /(\$?[A-Z]{1,3})(\$?)(\d+)(?![\d(])/g,
        (ref, c: string, abs: string, r: string) => (abs ? ref : `${c}${Number(r) + shift}`),
      );
      return `<c r="${col}${row}"${attrs}><f>${text}</f>`;
    },
  );
}

async function buildListingFile(
  bytes: Uint8Array,
  boutique: ListingBoutique | undefined,
  rows: ListingCells | undefined,
): Promise<Uint8Array> {
  const { CFB } = await import("xlsx");
  const zip = CFB.read(bytes, { type: "array" });
  const entry = CFB.find(zip, LISTING_SHEET_XML);
  if (!entry?.content) throw new Error("The listing sheet file is not as expected");
  const read = (content: unknown) =>
    new TextDecoder().decode(content instanceof Uint8Array ? content : new Uint8Array(content as ArrayLike<number>));
  const write = (e: { content: unknown; size: number }, text: string) => {
    const encoded = new TextEncoder().encode(text);
    e.content = encoded;
    e.size = encoded.length;
  };

  let xml = read(entry.content);
  const top: Record<string, string> = {};
  if (boutique?.name) top.H = boutique.name;
  if (boutique?.code) top.N = boutique.code;
  if (rows?.size) {
    xml = unshareFormulas(xml);
    xml = xml.replace(/<row r="(\d+)"[^>]*>[\s\S]*?<\/row>/g, (rowXml, r: string) => {
      const values = rows.get(Number(r));
      return values ? fillRow(rowXml, Number(r), values) : rowXml;
    });
    // The automatic boxes (prices, GST, Status) work themselves out again
    // when the file is opened.
    const book = CFB.find(zip, WORKBOOK_XML);
    if (book?.content) write(book, read(book.content).replace(/<calcPr\s*\/>/, '<calcPr fullCalcOnLoad="1"/>'));
  }
  if (Object.keys(top).length) {
    xml = xml.replace(/<row r="1"[^>]*>[\s\S]*?<\/row>/, (rowXml) => fillRow(rowXml, 1, top));
  }
  write(entry, xml);
  return new Uint8Array(CFB.write(zip, { fileType: "zip", type: "array", compression: true }) as ArrayBuffer | number[]);
}

export async function fetchListingTemplate(): Promise<Uint8Array> {
  const res = await fetch(LISTING_TEMPLATE_URL);
  if (!res.ok) throw new Error("Could not download the listing sheet");
  return new Uint8Array(await res.arrayBuffer());
}

// A CSV of the sheet holds only its Product Listing tab. The category table
// an empty box falls back to (Size range, Pack contains, Pieces, the courier
// floor) is in the hidden Lists tab, so it is taken from the AllBoutiqs sheet
// itself: without it an empty Size range would upload a Made to Order
// product with no sizes.
export async function addListingHelperTabs(workbook: WorkBook): Promise<WorkBook> {
  if (workbook.SheetNames.length > 1) return workbook;
  let bytes: Uint8Array;
  try {
    bytes = await fetchListingTemplate();
  } catch {
    throw new Error("Could not load the AllBoutiqs category list a CSV needs - check the internet and upload again");
  }
  const XLSX = await import("xlsx");
  const template = XLSX.read(bytes, { type: "array" });
  const listing = findListingSheet(template)?.name;
  for (const name of template.SheetNames) {
    if (name === listing || workbook.Sheets[name]) continue;
    workbook.SheetNames.push(name);
    workbook.Sheets[name] = template.Sheets[name];
  }
  return workbook;
}

function saveFile(bytes: Uint8Array, filename: string) {
  const url = URL.createObjectURL(
    new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const fileCode = (boutique?: ListingBoutique) => boutique?.code?.trim().replace(/[^\w-]+/g, "") || "";

// The empty sheet, with the boutique's name and code filled in at the top
// when given (if that ever fails, the plain sheet still downloads).
export async function downloadListingTemplate(boutique?: ListingBoutique): Promise<void> {
  let bytes = await fetchListingTemplate();
  if (boutique?.name || boutique?.code) {
    try {
      bytes = await buildListingFile(bytes, boutique, undefined);
    } catch (e) {
      console.warn("Listing sheet: boutique details not filled in", e);
    }
  }
  const code = fileCode(boutique);
  saveFile(bytes, `AllBoutiqs Product Listing${code ? ` - ${code}` : ""}.xlsx`);
}

// The sheet with rows filled in (an export of the boutique's products).
export async function downloadFilledListing(
  template: Uint8Array,
  boutique: ListingBoutique | undefined,
  rows: ListingCells,
): Promise<void> {
  const bytes = await buildListingFile(template, boutique, rows);
  const code = fileCode(boutique);
  const now = new Date();
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  saveFile(bytes, `AllBoutiqs Products${code ? ` - ${code}` : ""} - ${date}.xlsx`);
}
