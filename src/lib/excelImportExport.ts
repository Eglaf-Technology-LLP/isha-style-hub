// xlsx is a large library (~600KB) only ever needed on the two admin/
// vendor import-export dialogs - dynamically imported so the storefront's
// main bundle (loaded by every anonymous shopper) never carries it.
async function loadXlsx() {
  return import("xlsx");
}

// Every cell comes back as a string (or undefined) regardless of how
// Excel typed it - callers parse numbers/booleans themselves rather than
// trusting XLSX's own type inference, which gets it wrong often enough
// (a SKU that looks numeric, a "TRUE" typed as text vs boolean) to not be
// worth relying on.
export async function parseWorkbook(file: File): Promise<Record<string, string>[]> {
  return workbookRows(await readWorkbook(file));
}

// The whole workbook, for importers that read more than a plain table (the
// product listing sheet: its header isn't on row 1, and it has helper tabs).
export async function readWorkbook(file: File): Promise<import("xlsx").WorkBook> {
  const XLSX = await loadXlsx();
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (isTextFile(file, bytes)) return XLSX.read(decodeText(bytes), { type: "string" });
  return XLSX.read(bytes, { type: "array" });
}

// A CSV is decoded here, not by SheetJS: without a BOM it reads the bytes as
// Latin-1, which garbles ₹ ▼ ✓ in the UTF-8 files Google Sheets, WPS, Numbers
// and phones save (10 Dec 2026: a listing sheet CSV was not recognised).
// A real spreadsheet only named .csv (zip = .xlsx/.ods, OLE = .xls) is not.
function isTextFile(file: File, bytes: Uint8Array): boolean {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return false;
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) return false;
  return /\.(csv|tsv|txt)$/i.test(file.name) || /^text\/(csv|tab-separated-values)/i.test(file.type);
}

// UTF-8 (with or without BOM), UTF-16 (Excel's "Unicode Text"), else
// Windows-1252 (Excel's plain "CSV (Comma delimited)"; ₹ ▼ ✓ are already
// "?" in such a file).
function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

// First sheet as rows keyed by the row-1 headers - see parseWorkbook.
export async function workbookRows(workbook: import("xlsx").WorkBook): Promise<Record<string, string>[]> {
  const XLSX = await loadXlsx();
  const firstSheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[firstSheetName];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: "",
    raw: false,
  });
  return rows.map((row) => {
    const stringRow: Record<string, string> = {};
    for (const key of Object.keys(row)) {
      stringRow[key] = String(row[key] ?? "").trim();
    }
    return stringRow;
  });
}

// Several sheets in one file (e.g. a statement and its summaries).
export async function buildWorkbookSheets(
  sheets: { name: string; rows: Record<string, unknown>[] }[],
  filename: string,
): Promise<void> {
  const XLSX = await loadXlsx();
  const workbook = XLSX.utils.book_new();
  for (const { name, rows } of sheets) {
    const sheet = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Note: "Nothing in this period" }]);
    XLSX.utils.book_append_sheet(workbook, sheet, name.slice(0, 31));
  }
  XLSX.writeFile(workbook, filename);
}

export async function buildWorkbook(rows: Record<string, unknown>[], filename: string): Promise<void> {
  const XLSX = await loadXlsx();
  const sheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Sheet1");
  XLSX.writeFile(workbook, filename);
}

// Shared codec for every free-form key-value field in this schema
// (products.specifications, a variant's options) - "label:value;label:value"
// is bulk-editable in a single Excel cell without needing a fixed column
// list, matching how genuinely free-form this data already is.
export function parsePairs(raw: string): { label: string; value: string }[] {
  if (!raw.trim()) return [];
  return raw
    .split(";")
    .map((pair) => pair.trim())
    .filter(Boolean)
    .map((pair) => {
      const idx = pair.indexOf(":");
      if (idx === -1) return { label: pair.trim(), value: "" };
      return { label: pair.slice(0, idx).trim(), value: pair.slice(idx + 1).trim() };
    })
    .filter((p) => p.label);
}

export function stringifyPairs(pairs: { label: string; value: string }[]): string {
  return pairs
    .filter((p) => p.label)
    .map((p) => `${p.label}:${p.value}`)
    .join(";");
}

export function parseBoolean(raw: string, fallback = true): boolean {
  const normalized = raw.trim().toLowerCase();
  if (!normalized) return fallback;
  return normalized === "true" || normalized === "yes" || normalized === "1";
}

export function parseNumberOrNull(raw: string): number | null {
  if (!raw.trim()) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}
