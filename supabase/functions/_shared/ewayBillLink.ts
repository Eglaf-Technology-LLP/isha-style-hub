// Short links to e-way bill PDFs for the courier.
//
// Shiprocket refused every e-way bill booking with "Save Eway Bill Detail
// Error" (stage, 7 Dec 2026: 3 out of 3). The PDF went as a storage signed
// link of ~430 characters - a likely cause, since Shiprocket's docs don't
// describe ewaybill_url at all. This link is ~135 characters:
//
//   <project>/functions/v1/eway-bill-pdf/<bill id>-<expiry>-<signature>.pdf
//
// signed with HMAC-SHA256 under the project's service role key (which never
// leaves the server), and good for 30 days like the signed link was - the
// pickup and the journey. The eway-bill-pdf function checks it and serves
// that one bill's PDF.

const LINK_DAYS = 30;
const SIG_CHARS = 22; // 132 bits of the HMAC

function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sign(payload: string): Promise<string> {
  const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!secret) throw new Error("SUPABASE_SERVICE_ROLE_KEY not set");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`eway-bill-pdf:${payload}`));
  return base64url(new Uint8Array(mac)).slice(0, SIG_CHARS);
}

function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// The courier's link to this bill's PDF.
export async function ewayBillPdfLink(billId: string, now = Date.now()): Promise<string> {
  const id = billId.replace(/-/g, "").toLowerCase();
  const expiry = Math.floor(now / 1000 + LINK_DAYS * 86_400).toString(36);
  const signature = await sign(`${id}.${expiry}`);
  const base = (Deno.env.get("SUPABASE_URL") ?? "").trim().replace(/\/+$/, "");
  return `${base}/functions/v1/eway-bill-pdf/${id}-${expiry}-${signature}.pdf`;
}

// The bill id a link's last part stands for, or null when it was altered,
// made up or has run out.
export async function ewayBillIdFromLink(token: string, now = Date.now()): Promise<string | null> {
  const m = /^([0-9a-f]{32})-([0-9a-z]{1,10})-([A-Za-z0-9_-]+?)(?:\.pdf)?$/.exec(token);
  if (!m) return null;
  const [, id, expiry, signature] = m;
  if (parseInt(expiry, 36) * 1000 <= now) return null;
  if (!sameText(await sign(`${id}.${expiry}`), signature)) return null;
  return `${id.slice(0, 8)}-${id.slice(8, 12)}-${id.slice(12, 16)}-${id.slice(16, 20)}-${id.slice(20)}`;
}
