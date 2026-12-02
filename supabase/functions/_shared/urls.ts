// Addresses that differ between live and stage.
//
// SITE_URL: the website that email buttons and links open. Live leaves it
// unset, so links go to https://allboutiqs.com as before. Stage sets it to
// the stage website, so a stage email never sends anyone to live.
//
// SUPABASE_URL: this project's own address, set by Supabase itself. Used for
// the email logo and the vendor's "accept order" link, so on stage they point
// at stage's storage and stage's accept-vendor-order function.
export const SITE_URL = (Deno.env.get("SITE_URL")?.trim() || "https://allboutiqs.com").replace(/\/+$/, "");
export const SUPABASE_URL = (Deno.env.get("SUPABASE_URL") ?? "").trim().replace(/\/+$/, "");

// The website an order's email links to: SITE_URL, or - for an order placed
// from a copy of the site running on a developer's computer (orders.site_url,
// filled only by development builds) - that localhost address, so testing
// locally against stage stays local (client, 2 Dec 2026). Anything else in
// site_url is ignored (no other website's link can get into an email), and
// live never links to localhost.
const LOCAL_SITE_RE = /^http:\/\/(localhost|127\.0\.0\.1)(:\d{2,5})?$/;
export function linkBase(orderSiteUrl: string | null | undefined): string {
  const candidate = (orderSiteUrl ?? "").trim().replace(/\/+$/, "");
  if (SITE_URL === "https://allboutiqs.com" || !LOCAL_SITE_RE.test(candidate)) return SITE_URL;
  return candidate;
}

// orders.site_url, read on its own so a database without that column
// (before migration 20261202100000) still sends its emails.
// deno-lint-ignore no-explicit-any
export async function orderLinkBase(supabase: any, orderId: string): Promise<string> {
  const { data, error } = await supabase.from("orders").select("site_url").eq("id", orderId).maybeSingle();
  return error ? SITE_URL : linkBase(data?.site_url);
}
