import { corsHeaders, errorMessage, jsonResponse, serviceClient } from "../_shared/auth.ts";
// The website the email link sends the boutique to (live).
const SITE_URL = "https://allboutiqs.com";

// Old new-order email links (one-time token) -> the order they were about.
//
// Only the boutique confirms an order, with the Confirm order button in its
// Seller Dashboard (client, 27 Nov 2026). Since 1 Dec 2026 the email's
// button just opens the order: /vendor/confirm-order?vo=<part id> on the
// site, which sends a signed-in boutique to its Orders (the order
// highlighted), an admin to Admin Orders, and anyone else to sign in. This
// function only serves emails sent before that, whose links carry a token:
//   GET  ?token=        -> redirect to /vendor/confirm-order?token= (the site)
//   POST { token }      -> { vendor_order_id } | { result: "invalid" }
// Nothing here confirms an order any more.

const TOKEN_RE = /^[a-f0-9]{64}$/;

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  if (req.method === "GET") {
    const token = new URL(req.url).searchParams.get("token") ?? "";
    const target = `${SITE_URL}/vendor/confirm-order${TOKEN_RE.test(token) ? `?token=${token}` : ""}`;
    return new Response(null, {
      status: 302,
      headers: { Location: target, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
    });
  }
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  try {
    const body = await req.json().catch(() => ({}));
    const token = String(body.token ?? "");
    if (!TOKEN_RE.test(token)) return jsonResponse({ result: "invalid" });

    const supabase = serviceClient();
    const { data: tokenRow, error } = await supabase
      .from("vendor_order_acceptance_tokens")
      .select("vendor_order_id")
      .eq("token_hash", await sha256(token))
      .maybeSingle();
    if (error) throw error;
    // An expired or used link still opens its order (sign-in is needed there).
    if (!tokenRow) return jsonResponse({ result: "invalid" });
    return jsonResponse({ vendor_order_id: tokenRow.vendor_order_id });
  } catch (e) {
    console.error("accept-vendor-order failed", errorMessage(e));
    return jsonResponse({ error: "Something went wrong. Please open the order from your Seller Dashboard." }, 500);
  }
});
