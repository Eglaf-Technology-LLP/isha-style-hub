// The AllBoutiqs product listing sheet a boutique fills in (client's
// "AllBoutiqs V43 Product Listing Excel - FINAL v22", 17 Dec 2026; FINAL v12
// before it), kept as the client made it:
// its ▼ lists, colours, Status column and hidden helper tabs only survive in
// the original file - SheetJS can't write them, so boxes are filled by
// editing the sheet's XML inside the file. Read back by listingSheetV12.ts;
// products are written into it by listingSheetExport.ts.
import type { WorkBook } from "xlsx";
import type { GstRule } from "@/lib/gst";
import { findListingSheet } from "@/lib/listingSheetImport";

export const LISTING_TEMPLATE_URL = "/templates/allboutiqs-product-listing-v22.xlsx";

// "Product Listing" is the template's first sheet.
const LISTING_SHEET_XML = "/xl/worksheets/sheet1.xml";
const WORKBOOK_XML = "/xl/workbook.xml";
const WORKBOOK_RELS = "/xl/_rels/workbook.xml.rels";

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

// Writes values into a sheet's rows, making the rows that aren't there.
function writeCells(xml: string, cells: ListingCells): string {
  const left = new Map(cells);
  xml = xml.replace(/<row r="(\d+)"[^>]*?(?:\/>|>[\s\S]*?<\/row>)/g, (rowXml, r: string) => {
    const values = left.get(Number(r));
    if (!values) return rowXml;
    left.delete(Number(r));
    // spans only hints which columns a row uses; the new boxes are outside it.
    const open = rowXml.replace(/ spans="[^"]*"/, "");
    return fillRow(open.endsWith("/>") ? `${open.slice(0, -2).trimEnd()}></row>` : open, Number(r), values);
  });
  for (const [r, values] of [...left.entries()].sort((a, b) => a[0] - b[0])) {
    const row = fillRow(`<row r="${r}"></row>`, r, values);
    const next = [...xml.matchAll(/<row r="(\d+)"/g)].find((m) => Number(m[1]) > r);
    xml = next ? `${xml.slice(0, next.index)}${row}${xml.slice(next.index)}` : xml.replace("</sheetData>", `${row}</sheetData>`);
  }
  return xml;
}

export interface CategoryGst {
  name: string;
  rule: GstRule | null;
}

// GST in the sheet (user, 17 Dec 2026). The client's sheet works GST out in
// its hidden Calc tab with Sarees always at 5%, but the upload prices every
// product with its category's HSN rule in the database (gst_rate up to
// price_limit of value, gst_rate_above_limit above; no HSN = no GST). So a
// download carries the database's rules, by category name, in the hidden
// Lists tab (BH:BK), and the Calc boxes read them from there:
// - AC (GST %): the category's rule; a category not in the table (typed
//   with "Other") keeps the sheet's 5% / 18% at Rs 2,500, now for Sarees too;
// - AE and AI (the "MRP Rs 2,626 - 2,950" checks): for every category whose
//   rule has a price band, not "every category but Sarees".
// The two help texts that say "Sarees always 5%" lose that sentence.
const GST_TABLE = "Lists!$BH$2:$BK$500";
const GST_NAMES = "Lists!$BH$2:$BH$500";
const GST_HEADERS = { BH: "GST cat", BI: "GST %", BJ: "GST limit", BK: "GST % above" };
const GST_CELL = /IF\(\$F(\d+)="Sarees",0\.05,IF\(\$AB\1\/1\.05&lt;=2500,0\.05,0\.18\)\)/g;
const NOT_SAREES = /\$F(\d+)&lt;&gt;"Sarees"/g;
const SAREES_HELP = [" Sarees always 5%.", " &quot;SAREES: always 5% – this rule is not for Sarees.&quot;"];

export function applyCategoryGst(
  sheets: { listing: string; lists: string; calc: string },
  categories: CategoryGst[],
): { listing: string; lists: string; calc: string } {
  const look = (r: string, col: number) => `VLOOKUP($F${r},${GST_TABLE},${col},0)`;
  const listed = (r: string) => `ISNUMBER(MATCH($F${r},${GST_NAMES},0))`;
  let gstCells = 0;
  let bandChecks = 0;
  const calc = sheets.calc
    .replace(GST_CELL, (_all, r: string) => {
      gstCells++;
      const rate = `IF(N(${look(r, 3)})&gt;0,IF($AB${r}/(1+${look(r, 2)}/100)&lt;=${look(r, 3)},${look(r, 2)},${look(r, 4)}),${look(r, 2)})/100`;
      return `IF(${listed(r)},${rate},IF($AB${r}/1.05&lt;=2500,0.05,0.18))`;
    })
    .replace(NOT_SAREES, (_all, r: string) => {
      bandChecks++;
      return `IF(${listed(r)},N(${look(r, 3)})&gt;0,TRUE)`;
    });
  if (!gstCells || !bandChecks) throw new Error("The listing sheet's GST boxes are not as expected");

  const rows: ListingCells = new Map([[1, { ...GST_HEADERS }]]);
  categories.forEach((c, i) => {
    const band = c.rule?.price_limit != null && c.rule.gst_rate_above_limit != null;
    rows.set(i + 2, {
      BH: c.name,
      BI: Number(c.rule?.gst_rate ?? 0),
      ...(band ? { BJ: Number(c.rule!.price_limit), BK: Number(c.rule!.gst_rate_above_limit) } : {}),
    });
  });
  let lists = writeCells(sheets.lists, rows);
  lists = lists.replace(/<dimension ref="A1:([A-Z]+)(\d+)"/, (_all, col: string, row: string) => {
    const lastCol = colNumber(col) < colNumber("BK") ? "BK" : col;
    return `<dimension ref="A1:${lastCol}${Math.max(Number(row), categories.length + 1)}"`;
  });

  let listing = sheets.listing;
  for (const text of SAREES_HELP) listing = listing.split(text).join("");
  return { listing, lists, calc };
}

async function buildListingFile(
  bytes: Uint8Array,
  boutique: ListingBoutique | undefined,
  rows: ListingCells | undefined,
  gst?: CategoryGst[],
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

  // The automatic boxes (prices, GST, Status) work themselves out again
  // when the file is opened.
  const calcOnLoad = () => {
    const book = CFB.find(zip, WORKBOOK_XML);
    if (book?.content) {
      write(book, read(book.content).replace(/<calcPr(?![^>]*fullCalcOnLoad)/, '<calcPr fullCalcOnLoad="1"'));
    }
  };
  // A tab's file inside the workbook, by the tab's name.
  const sheetEntry = (name: string) => {
    const attrs = (tag: string) => Object.fromEntries([...tag.matchAll(/([\w:]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
    const book = CFB.find(zip, WORKBOOK_XML);
    const rels = CFB.find(zip, WORKBOOK_RELS);
    if (!book?.content || !rels?.content) return null;
    const sheet = [...read(book.content).matchAll(/<sheet\b[^>]*>/g)].map((m) => attrs(m[0])).find((a) => a.name === name);
    const rel = [...read(rels.content).matchAll(/<Relationship\b[^>]*>/g)]
      .map((m) => attrs(m[0]))
      .find((a) => sheet && a.Id === sheet["r:id"]);
    if (!rel?.Target) return null;
    const found = CFB.find(zip, rel.Target.startsWith("/") ? rel.Target : `/xl/${rel.Target}`);
    return found?.content ? found : null;
  };

  let xml = read(entry.content);
  if (gst) {
    try {
      const lists = sheetEntry("Lists");
      const calc = sheetEntry("Calc");
      if (!lists || !calc) throw new Error("The listing sheet's Lists / Calc tabs are not there");
      const done = applyCategoryGst({ listing: xml, lists: read(lists.content), calc: read(calc.content) }, gst);
      xml = done.listing;
      write(lists, done.lists);
      write(calc, done.calc);
      calcOnLoad();
    } catch (e) {
      // The sheet still works; only its GST boxes show the sheet's own rule.
      console.warn("Listing sheet: GST rules not written", e);
    }
  }
  const top: Record<string, string> = {};
  if (boutique?.name) top.H = boutique.name;
  if (boutique?.code) top.N = boutique.code;
  if (rows?.size) {
    xml = unshareFormulas(xml);
    xml = xml.replace(/<row r="(\d+)"[^>]*>[\s\S]*?<\/row>/g, (rowXml, r: string) => {
      const values = rows.get(Number(r));
      return values ? fillRow(rowXml, Number(r), values) : rowXml;
    });
    calcOnLoad();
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

// Every category's GST rule from the database, for applyCategoryGst (none if
// it can't be read: the sheet then keeps its own rule).
async function categoryGst(): Promise<CategoryGst[] | undefined> {
  try {
    const { loadCategoryGstByName } = await import("@/lib/gst");
    return await loadCategoryGstByName();
  } catch (e) {
    console.warn("Listing sheet: category GST rules not read", e);
    return undefined;
  }
}

// The empty sheet, with the database's GST rules and the boutique's name
// and code filled in at the top when given (if that ever fails, the plain
// sheet still downloads).
export async function downloadListingTemplate(boutique?: ListingBoutique): Promise<void> {
  let bytes = await fetchListingTemplate();
  try {
    bytes = await buildListingFile(bytes, boutique, undefined, await categoryGst());
  } catch (e) {
    console.warn("Listing sheet: boutique details not filled in", e);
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
  const bytes = await buildListingFile(template, boutique, rows, await categoryGst());
  const code = fileCode(boutique);
  const now = new Date();
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  saveFile(bytes, `AllBoutiqs Products${code ? ` - ${code}` : ""} - ${date}.xlsx`);
}
