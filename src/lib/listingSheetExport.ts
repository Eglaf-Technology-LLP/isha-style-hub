import { FREE_SIZE, SIZE_ORDER, findListingSheet, headerKey } from "@/lib/listingSheetImport";
import { AUTOMATIC_HEADERS, colForHeader, readColumns, type Col } from "@/lib/listingSheetV12";
import type { ListingCells } from "@/lib/listingTemplate";

// A boutique's products -> rows of the AllBoutiqs listing sheet v12 (the
// sheet listingSheetV12.ts reads), so the export looks like what the
// boutique filled in: one row per colour (1, then 1A, 1B... under it), stock
// per size for Ready to Ship, Size range for Made to Order (no stock), MRP +
// Discount %, the extra charge for bigger sizes, and the product's details in
// their own boxes. Boxes the sheet works out itself (HSN, GST, selling price,
// Status) are left to its formulas.
// What a box can't hold (a price per size that isn't one extra charge, a
// size the sheet has no box for, other product details, review status,
// photos already on the site) goes in "Note to AllBoutiqs" - FINAL v22 has
// no such box (client, 16 Dec 2026), so there it is left out.

export interface ListingExportVariant {
  sku: string | null;
  price: number | null;
  stock: number | null;
  options: unknown;
  images?: string[] | null;
  created_at?: string | null;
}

export interface ListingExportProduct {
  name: string;
  description: string | null;
  category_id: string | null;
  sku: string | null;
  price: number;
  compare_at_price: number | null;
  stock_quantity: number | null;
  is_active: boolean | null;
  approval_status?: string | null;
  rejection_reason?: string | null;
  images: string[] | null;
  video_url?: string | null;
  specifications: unknown;
  is_returnable: boolean | null;
  cod_available: boolean | null;
  prep_days: number | null;
  made_to_order: boolean | null;
  sold_out_action: string | null;
  sold_out_extra_amount: number | null;
  sold_out_extra_pct: number | null;
  sold_out_extra_days: number | null;
  customisable: boolean | null;
  customisation_pct: number | null;
  customisation_days: number | null;
  ai_content_status: string | null;
  product_variants: ListingExportVariant[] | null;
}

// Where each box is in the template: column letters, and its product rows.
export interface ListingLayout {
  cols: Partial<Record<Col, string>>;
  sizeCols: Record<string, string>;
  firstRow: number; // Excel row number of the first product row
  lastRow: number;
}

export async function readListingLayout(template: Uint8Array): Promise<ListingLayout> {
  const XLSX = await import("xlsx");
  const workbook = XLSX.read(template, { type: "array", sheets: 0 });
  const found = findListingSheet(workbook);
  if (!found) throw new Error("The listing sheet file is not as expected");
  const { cols, sizes } = readColumns(found.layout.ws, found.layout.headerRow);
  const letters: Partial<Record<Col, string>> = {};
  for (const [col, c] of Object.entries(cols) as [Col, number][]) letters[col] = XLSX.utils.encode_col(c);
  return {
    cols: letters,
    sizeCols: Object.fromEntries(sizes.map((s) => [s.size, XLSX.utils.encode_col(s.col)])),
    firstRow: found.layout.firstDataRow + 1,
    lastRow: found.layout.lastRow + 1,
  };
}

// The sheet's ▼ list texts.
const LISTING_TYPE = { mto: "Made to Order", rts: "Ready to Ship" };
// The photos are already with AllBoutiqs (v22 has only the folder and the
// boutique's own Drive).
const PHOTOS_SENT = "✓ Uploaded in my AllBoutiqs folder";
const AI_TEXT: Record<string, string> = {
  none: "No AI – real photos only",
  ai_enhanced: "AI only for background / light / crop",
  ai_model: "AI model photo – extra (real photos also given)",
  fully_ai: "✗ AI-made product (not allowed)",
};

// Product details -> their own box (the rest go in the note).
const DETAIL_COLS = new Set<Col>(["fabric", "pack", "pieces", "blouse", "lining", "model", "wash", "work", "occasion"]);
const DETAIL_BOX: [RegExp, Col][] = [
  [/^fabric$/i, "fabric"],
  [/^(pack(age)?\s*(contents?|contains)|pack)$/i, "pack"],
  [/^((no\.?|number) of )?pieces$/i, "pieces"],
  [/^blouse$/i, "blouse"],
  [/^lining$/i, "lining"],
  [/^model/i, "model"],
  [/^wash/i, "wash"],
  [/^work$/i, "work"],
  [/^occasion$/i, "occasion"],
];

const optionValue = (options: unknown, key: RegExp): string => {
  if (!options || typeof options !== "object") return "";
  for (const [k, v] of Object.entries(options as Record<string, unknown>)) {
    if (key.test(k.trim()) && v != null && String(v).trim()) return String(v).trim();
  }
  return "";
};

// A variant's size as the sheet's size boxes name it (null = no box for it).
function sheetSize(raw: string): string | null {
  const t = raw.toUpperCase().replace(/\s+/g, "");
  if (t === "FREESIZE" || t === "FREE" || t === "ONESIZE") return FREE_SIZE;
  if (t === "2XL") return "XXL";
  if (t === "XXXL") return "3XL";
  return SIZE_ORDER.includes(t) ? t : null;
}

const rupees = (n: number) => Math.round(n);

// The Discount % that turns this MRP into this selling price the way the
// sheet does (MRP − round(MRP × % / 100)); null if none does.
function discountFor(mrp: number, selling: number): number | null {
  for (const places of [0, 1, 2, 4]) {
    const f = 10 ** places;
    const pct = Math.round((1 - selling / mrp) * 100 * f) / f;
    if (pct > 0 && pct < 100 && mrp - Math.round((mrp * pct) / 100) === selling) return pct;
  }
  return null;
}

// "XS to 3XL" (or "S, M, XL" when sizes are skipped).
function sizeRangeText(sizes: string[]): string {
  if (sizes.includes(FREE_SIZE)) return FREE_SIZE;
  const idx = [...new Set(sizes.map((s) => SIZE_ORDER.indexOf(s)))].sort((a, b) => a - b);
  if (!idx.length) return "Custom fit only";
  const contiguous = idx.every((v, i) => i === 0 || v === idx[i - 1] + 1);
  if (idx.length === 1) return SIZE_ORDER[idx[0]];
  return contiguous ? `${SIZE_ORDER[idx[0]]} to ${SIZE_ORDER[idx[idx.length - 1]]}` : idx.map((i) => SIZE_ORDER[i]).join(", ");
}

const colourLetters = (n: number): string => {
  // 1 -> A ... 26 -> Z, 27 -> AA
  let s = "";
  for (let k = n; k > 0; k = Math.floor((k - 1) / 26)) s = String.fromCharCode(65 + ((k - 1) % 26)) + s;
  return s;
};

interface ColourGroup {
  colour: string;
  variants: ListingExportVariant[];
}

// One colour's sizes, stock and price: the base price, and the sizes that
// cost more as one "Extra charge for sizes" when they can be. Ready to Ship
// (FINAL v22, client 17 Dec 2026): the range may skip a size the product
// doesn't have (XXL to 4XL without 3XL); Made to Order's range has no gaps.
function priceGroup(group: ColourGroup, fallbackPrice: number, mto: boolean) {
  const sized = group.variants.map((v) => {
    const raw = optionValue(v.options, /^sizes?$/i);
    return { v, raw, size: raw ? sheetSize(raw) : null, price: rupees(Number(v.price ?? fallbackPrice)) };
  });
  const base = sized.length ? Math.min(...sized.map((s) => s.price)) : rupees(fallbackPrice);
  const higher = sized.filter((s) => s.price > base);
  let big: { text: string; rs: number } | null = null;
  const notes: string[] = [];
  if (higher.length) {
    const diffs = new Set(higher.map((s) => s.price - base));
    const idx = higher.map((s) => (s.size ? SIZE_ORDER.indexOf(s.size) : -1));
    const from = Math.min(...idx);
    const to = Math.max(...idx);
    const groupIdx = new Set(sized.map((s) => (s.size ? SIZE_ORDER.indexOf(s.size) : -1)));
    const oneCharge =
      diffs.size === 1 &&
      from >= 0 &&
      idx.every((i) => i >= 0) &&
      (!mto || new Set(idx).size === to - from + 1) &&
      [...groupIdx].every((i) => i < from || i > to || idx.includes(i));
    if (oneCharge) {
      big = { text: from === to ? `${SIZE_ORDER[from]} only` : `${SIZE_ORDER[from]} to ${SIZE_ORDER[to]}`, rs: [...diffs][0] };
    } else {
      notes.push(`Price by size: ${higher.map((s) => `${s.raw || "?"} ₹${s.price.toLocaleString("en-IN")}`).join(", ")}`);
    }
  }
  const unmapped = sized.filter((s) => s.raw && !s.size);
  if (unmapped.length) {
    notes.push(`Sizes with no box in this sheet: ${unmapped.map((s) => `${s.raw} (${Number(s.v.stock ?? 0)} in stock)`).join(", ")}`);
  }
  return { sized, base, big, notes };
}

export interface ListingExportResult {
  rows: ListingCells;
  products: number; // written
  leftOut: number; // did not fit in the sheet's rows
}

export function listingExportRows(
  products: ListingExportProduct[],
  layout: ListingLayout,
  ctx: { categoryName: (id: string | null) => string; defaultPrepDays: number | null },
): ListingExportResult {
  const rows: ListingCells = new Map();
  const { cols, sizeCols } = layout;
  const usedSkus = new Set(products.map((p) => (p.sku ?? "").trim().toLowerCase()).filter(Boolean));
  let next = layout.firstRow;
  let written = 0;
  let leftOut = 0;

  for (const p of products) {
    const mto = !!p.made_to_order;
    const variants = [...(p.product_variants ?? [])].sort((a, b) => (a.created_at ?? "").localeCompare(b.created_at ?? ""));
    const groups: ColourGroup[] = [];
    for (const v of variants) {
      const colour = optionValue(v.options, /^colou?rs?$/i);
      const group = groups.find((g) => g.colour.toLowerCase() === colour.toLowerCase());
      if (group) group.variants.push(v);
      else groups.push({ colour, variants: [v] });
    }
    if (!groups.length) groups.push({ colour: "", variants: [] });
    if (next + groups.length - 1 > layout.lastRow) {
      leftOut++;
      continue;
    }
    written++;
    const sr = written;

    const specs = Array.isArray(p.specifications) ? (p.specifications as { label?: unknown; value?: unknown }[]) : [];
    const detailValues: Partial<Record<Col, string | number>> = {};
    const otherDetails: string[] = [];
    for (const s of specs) {
      const label = String(s?.label ?? "").trim();
      const value = String(s?.value ?? "").trim();
      if (!label || !value) continue;
      // A detail named after one of the sheet's own boxes (left by an upload
      // of this sheet through the v11 reader - "MRP ₹", "Courier ₹", "GST ₹"):
      // the product's real data is already in those boxes.
      const key = headerKey(label);
      const sheetCol = colForHeader(key);
      if (AUTOMATIC_HEADERS.has(key) || (sheetCol && !DETAIL_COLS.has(sheetCol))) continue;
      const box = sheetCol ?? DETAIL_BOX.find(([re]) => re.test(label))?.[1];
      if (box && detailValues[box] === undefined) detailValues[box] = box === "pieces" && /^\d+$/.test(value) ? Number(value) : value;
      else otherDetails.push(`${label}: ${value}`);
    }

    const photoCount = (p.images?.length ?? 0) + (p.video_url ? 1 : 0);
    const status =
      p.approval_status === "rejected"
        ? `Rejected by AllBoutiqs${p.rejection_reason ? `: ${p.rejection_reason}` : ""}`
        : p.approval_status && p.approval_status !== "approved"
          ? "Waiting for AllBoutiqs review"
          : p.is_active === false
            ? "Hidden from the store"
            : "";

    const priced = groups.map((g) => priceGroup(g, Number(p.price), mto));
    const main = priced[0];

    groups.forEach((group, gi) => {
      const isMain = gi === 0;
      const { sized, base, big, notes } = priced[gi];
      const row: Record<string, string | number> = {};
      const set = (col: Col, value: string | number | null | undefined) => {
        const letter = cols[col];
        if (letter && value !== null && value !== undefined && value !== "") row[letter] = value;
      };

      // Sr, type, SKU, colour
      set("sr", isMain ? sr : `${sr}${colourLetters(gi)}`);
      set("listingType", mto ? LISTING_TYPE.mto : LISTING_TYPE.rts);
      let sku = (p.sku ?? "").trim();
      if (!isMain) {
        // The colour's own code: its variants' SKU without the size (EX-0981-M -> EX-0981).
        const stems = new Set(
          sized.map((s) => {
            const vs = (s.v.sku ?? "").trim();
            const suffix = `-${s.raw.replace(/\s+/g, "").toUpperCase()}`;
            return s.raw && vs.toUpperCase().endsWith(suffix) ? vs.slice(0, -suffix.length) : vs;
          }),
        );
        sku = stems.size === 1 ? [...stems][0] : "";
        if (!sku || sku.toLowerCase() === (p.sku ?? "").trim().toLowerCase()) {
          sku = `${p.sku ?? "SKU"}-${group.colour.replace(/\s+/g, "").toUpperCase() || colourLetters(gi)}`;
        }
        let unique = sku;
        for (let n = 2; usedSkus.has(unique.toLowerCase()); n++) unique = `${sku}-${n}`;
        sku = unique;
        usedSkus.add(sku.toLowerCase());
      }
      set("sku", sku);
      set("colour", group.colour);

      // Stock per size (Ready to Ship) / Size range (Made to Order)
      if (!mto) {
        const stock: Record<string, number> = {};
        for (const s of sized) {
          const size = s.size ?? (!s.raw ? FREE_SIZE : null);
          if (size) stock[size] = (stock[size] ?? 0) + Math.max(0, Number(s.v.stock ?? 0));
        }
        if (!sized.length) stock[FREE_SIZE] = Math.max(0, Number(p.stock_quantity ?? 0));
        for (const [size, n] of Object.entries(stock)) if (sizeCols[size]) row[sizeCols[size]] = n;
      } else {
        if (isMain || sizeRangeText(sized.flatMap((s) => (s.size ? [s.size] : []))) !== sizeRangeText(main.sized.flatMap((s) => (s.size ? [s.size] : [])))) {
          set("sizeRange", sizeRangeText(sized.flatMap((s) => (s.size ? [s.size] : []))));
        }
        // No stock: the size boxes are grey for Made to Order (client, 17 Dec 2026).
      }

      // Price: the main row's MRP + Discount %; a colour at another price has its own.
      const note: string[] = [];
      if (isMain) {
        const compare = p.compare_at_price != null ? rupees(Number(p.compare_at_price)) : null;
        const pct = compare && compare > base ? discountFor(compare, base) : null;
        if (pct !== null && compare) {
          set("mrp", compare);
          set("discountPct", pct);
        } else {
          set("mrp", base);
          if (compare && compare > base) note.push(`Crossed-out MRP on the site: ₹${compare.toLocaleString("en-IN")}`);
        }
      } else if (base !== main.base) {
        set("mrp", base);
        set("discountPct", 0);
      }
      if (big && (isMain || big.text !== main.big?.text || big.rs !== main.big?.rs)) {
        set("bigSizes", big.text);
        set("bigRs", big.rs);
      }
      note.push(...notes);

      // Photos: already on the site, not in a folder.
      const groupPhotos = isMain ? photoCount : group.variants.reduce((n, v) => n + (v.images?.length ?? 0), 0);
      if (photoCount > 0) {
        set("photos", PHOTOS_SENT);
        note.unshift(groupPhotos > 0 ? `Photos already on AllBoutiqs (${groupPhotos})` : "Photos already on AllBoutiqs");
      }

      if (isMain) {
        set("category", ctx.categoryName(p.category_id));
        set("dispatchDays", p.prep_days ?? ctx.defaultPrepDays);
        if (!mto && p.sold_out_action === "hide") set("soldOut", "Hide that size");
        if (!mto && p.sold_out_action === "made_to_order") {
          set("soldOut", "Make to order");
          const extra =
            p.sold_out_extra_amount != null
              ? Number(p.sold_out_extra_amount)
              : p.sold_out_extra_pct != null
                ? rupees((base * Number(p.sold_out_extra_pct)) / 100)
                : 0;
          set("soldOutRs", extra);
          set("soldOutDays", p.sold_out_extra_days);
        }
        if (p.customisable) {
          set("customisation", "Yes");
          set("customisationPct", p.customisation_pct);
          set("customisationDays", p.customisation_days);
        }
        for (const [col, value] of Object.entries(detailValues) as [Col, string | number][]) set(col, value);
        set("returnable", p.is_returnable ? "Yes" : "No");
        set("cod", p.cod_available ? "Yes" : "No");
        set("name", p.name);
        set("description", p.description ?? "");
        if (p.ai_content_status) set("ai", AI_TEXT[p.ai_content_status] ?? "");
        if (status) note.push(status);
        if (otherDetails.length) note.push(`Other details: ${otherDetails.join("; ")}`);
      }
      set("note", note.join(" · "));

      rows.set(next++, row);
    });
  }
  return { rows, products: written, leftOut };
}
