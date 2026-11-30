// The AllBoutiqs product listing sheet a boutique fills in (client's
// "Listing excel V43 - FINAL v12", 27 Nov 2026), kept as the client made it:
// its ▼ lists, colours, Status column and hidden helper tabs only survive in
// the original file - SheetJS can't write them. Read back by
// listingSheetV12.ts.
export const LISTING_TEMPLATE_URL = "/templates/allboutiqs-product-listing-v12.xlsx";

const escapeXml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Writes text into an existing, empty cell of the sheet XML (the template's
// "Boutique name" / "Boutique code" boxes), keeping its style.
function setCell(xml: string, ref: string, text: string): string {
  const empty = new RegExp(`<c r="${ref}"((?: s="\\d+")?)\\s*/>`);
  if (!empty.test(xml)) return xml;
  return xml.replace(empty, `<c r="${ref}"$1 t="inlineStr"><is><t xml:space="preserve">${escapeXml(text)}</t></is></c>`);
}

// Row 1 of "Product Listing" (sheet1): H1 = Boutique name, N1 = Boutique code.
async function prefill(bytes: Uint8Array, boutique: { name?: string | null; code?: string | null }): Promise<Uint8Array> {
  const { CFB } = await import("xlsx");
  const zip = CFB.read(bytes, { type: "array" });
  const entry = CFB.find(zip, "/xl/worksheets/sheet1.xml");
  if (!entry?.content) return bytes;
  const content = entry.content instanceof Uint8Array ? entry.content : new Uint8Array(entry.content as ArrayLike<number>);
  let xml = new TextDecoder().decode(content);
  if (boutique.name) xml = setCell(xml, "H1", boutique.name);
  if (boutique.code) xml = setCell(xml, "N1", boutique.code);
  entry.content = new TextEncoder().encode(xml);
  entry.size = entry.content.length;
  return new Uint8Array(CFB.write(zip, { fileType: "zip", type: "array", compression: true }) as ArrayBuffer | number[]);
}

// Downloads the sheet - with the boutique's name and code filled in at the
// top when given (if that ever fails, the plain sheet still downloads).
export async function downloadListingTemplate(boutique?: { name?: string | null; code?: string | null }): Promise<void> {
  const res = await fetch(LISTING_TEMPLATE_URL);
  if (!res.ok) throw new Error("Could not download the listing sheet");
  let bytes = new Uint8Array(await res.arrayBuffer());
  if (boutique?.name || boutique?.code) {
    try {
      bytes = await prefill(bytes, boutique);
    } catch (e) {
      console.warn("Listing sheet: boutique details not filled in", e);
    }
  }
  const code = boutique?.code?.trim().replace(/[^\w-]+/g, "");
  const filename = `AllBoutiqs Product Listing${code ? ` - ${code}` : ""}.xlsx`;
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
