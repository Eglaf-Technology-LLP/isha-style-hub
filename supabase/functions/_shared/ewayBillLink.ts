// Short links to the PDFs that go to the courier with an e-way bill booking:
// the e-way bill itself (ewaybill_url) and the document it was made on, the
// tax invoice or delivery challan (ewaybill_invoice).
//
// Shiprocket refused every e-way bill booking with "Save Eway Bill Detail
// Error" (stage, 7 Dec 2026: 3 out of 3). The PDF went as a storage signed
// link of ~430 characters - a likely cause, since Shiprocket's docs don't
// describe ewaybill_url at all. That wasn't it: Shiprocket support said on
// 10 Dec 2026 that ewaybill_invoice must be a PDF link too (we had sent the
// invoice number). These links are ~135-150 characters:
//
//   <project>/functions/v1/eway-bill-pdf/<bill id>-<expiry>-<signature>.pdf
//   <project>/functions/v1/document-pdf/<invoice|challan>-<id>-<expiry>-<signature>.pdf
//
// signed with HMAC-SHA256 under the project's service role key (which never
// leaves the server), each for its own purpose, and good for 30 days - the
// pickup and the journey. The eway-bill-pdf and document-pdf functions check
// them and serve that one PDF.

const LINK_DAYS = 30;
const SIG_CHARS = 22; // 132 bits of the HMAC

function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sign(purpose: string, payload: string): Promise<string> {
  const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!secret) throw new Error("SUPABASE_SERVICE_ROLE_KEY not set");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${purpose}:${payload}`));
  return base64url(new Uint8Array(mac)).slice(0, SIG_CHARS);
}

function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const compactId = (id: string) => id.replace(/-/g, "").toLowerCase();
const uuidOf = (id: string) => `${id.slice(0, 8)}-${id.slice(8, 12)}-${id.slice(12, 16)}-${id.slice(16, 20)}-${id.slice(20)}`;
const expiryFrom = (now: number) => Math.floor(now / 1000 + LINK_DAYS * 86_400).toString(36);
const functionsBase = () => `${(Deno.env.get("SUPABASE_URL") ?? "").trim().replace(/\/+$/, "")}/functions/v1`;

// ---------- the e-way bill ----------

// The courier's link to this bill's PDF.
export async function ewayBillPdfLink(billId: string, now = Date.now()): Promise<string> {
  const id = compactId(billId);
  const expiry = expiryFrom(now);
  const signature = await sign("eway-bill-pdf", `${id}.${expiry}`);
  return `${functionsBase()}/eway-bill-pdf/${id}-${expiry}-${signature}.pdf`;
}

// The bill id a link's last part stands for, or null when it was altered,
// made up or has run out.
export async function ewayBillIdFromLink(token: string, now = Date.now()): Promise<string | null> {
  const m = /^([0-9a-f]{32})-([0-9a-z]{1,10})-([A-Za-z0-9_-]+?)(?:\.pdf)?$/.exec(token);
  if (!m) return null;
  const [, id, expiry, signature] = m;
  if (parseInt(expiry, 36) * 1000 <= now) return null;
  if (!sameText(await sign("eway-bill-pdf", `${id}.${expiry}`), signature)) return null;
  return uuidOf(id);
}

// ---------- the document it was made on ----------

export type DocumentKind = "invoice" | "challan";

// The courier's link to a tax invoice's (invoices.id) or delivery challan's
// (delivery_challans.id) PDF.
export async function documentPdfLink(kind: DocumentKind, documentId: string, now = Date.now()): Promise<string> {
  const id = compactId(documentId);
  const expiry = expiryFrom(now);
  const signature = await sign(`document-pdf:${kind}`, `${id}.${expiry}`);
  return `${functionsBase()}/document-pdf/${kind}-${id}-${expiry}-${signature}.pdf`;
}

// Which document a link's last part stands for, or null when it was
// altered, made up or has run out.
export async function documentFromLink(
  token: string,
  now = Date.now(),
): Promise<{ kind: DocumentKind; id: string } | null> {
  const m = /^(invoice|challan)-([0-9a-f]{32})-([0-9a-z]{1,10})-([A-Za-z0-9_-]+?)(?:\.pdf)?$/.exec(token);
  if (!m) return null;
  const [, kind, id, expiry, signature] = m;
  if (parseInt(expiry, 36) * 1000 <= now) return null;
  if (!sameText(await sign(`document-pdf:${kind}`, `${id}.${expiry}`), signature)) return null;
  return { kind: kind as DocumentKind, id: uuidOf(id) };
}
