// Google reviews on the home page (client, 18 Dec 2026). Every 3 hours (cron,
// migration 20261218100000_google_reviews) this copies AllBoutiqs' Google
// reviews - who wrote it, the stars, the text, any photos or videos - and
// the overall rating and review count into google_reviews and
// google_review_summary. storefront_home() hands them to the home page.
//
// Source: the Google Business Profile API, signed in as the profile's owner
// or manager. Places API can't be used: it gives at most 5 reviews, no
// review photos, and its terms don't allow keeping the reviews.
//
// Secrets (see supabase/live-setup/GOOGLE_REVIEWS.md):
//   GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET, GOOGLE_OAUTH_REFRESH_TOKEN
//     the OAuth client and the owner's refresh token (scope business.manage)
//   GOOGLE_BUSINESS_LOCATION (optional) "accounts/<id>/locations/<id>"
//     needed only if the Google account manages more than one profile
// Until the first three are set it does nothing and the home page section
// stays hidden.
//
// Called by cron with the service role key, or by an admin (the answer
// then shows what it found: the profile, the rating and the count).

import { corsHeaders, errorMessage, getCallerUserId, isAdmin, jsonResponse, serviceClient } from "../_shared/auth.ts";
import { notifyAllAdmins } from "../_shared/notify.ts";
import { type GoogleApiReview, type GoogleReviewRow, LOCATION_PATTERN, reviewRow } from "../_shared/googleReviews.ts";

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void } | undefined;

// 50 a page (Google's most): up to 2,000 reviews.
const MAX_PAGES = 40;

interface GoogleConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  location: string | null;
}

function googleConfig(): GoogleConfig | null {
  const clientId = Deno.env.get("GOOGLE_OAUTH_CLIENT_ID")?.trim();
  const clientSecret = Deno.env.get("GOOGLE_OAUTH_CLIENT_SECRET")?.trim();
  const refreshToken = Deno.env.get("GOOGLE_OAUTH_REFRESH_TOKEN")?.trim();
  if (!clientId || !clientSecret || !refreshToken) return null;
  return { clientId, clientSecret, refreshToken, location: Deno.env.get("GOOGLE_BUSINESS_LOCATION")?.trim() || null };
}

function isServiceRoleCall(req: Request): boolean {
  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  try {
    return JSON.parse(atob((token.split(".")[1] ?? "").replace(/-/g, "+").replace(/_/g, "/"))).role === "service_role";
  } catch {
    return false;
  }
}

async function accessToken(cfg: GoogleConfig): Promise<string> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      refresh_token: cfg.refreshToken,
      grant_type: "refresh_token",
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.access_token) {
    throw new Error(`Google sign-in failed (${body.error_description || body.error || res.status}) - the refresh token may need renewing`);
  }
  return body.access_token;
}

async function googleGet(token: string, url: string): Promise<any> {
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Google ${new URL(url).hostname} answered ${res.status}: ${body?.error?.message || "no details"}`);
  return body;
}

// The profile to read: GOOGLE_BUSINESS_LOCATION, or the only one the Google
// account manages.
async function findLocation(token: string, cfg: GoogleConfig): Promise<string> {
  if (cfg.location) {
    if (!LOCATION_PATTERN.test(cfg.location)) {
      throw new Error(`GOOGLE_BUSINESS_LOCATION must look like accounts/123/locations/456, not "${cfg.location}"`);
    }
    return cfg.location;
  }
  const found = new Map<string, { account: string; title: string }>();
  let accountPage: string | undefined;
  do {
    const url = new URL("https://mybusinessaccountmanagement.googleapis.com/v1/accounts");
    url.searchParams.set("pageSize", "20");
    if (accountPage) url.searchParams.set("pageToken", accountPage);
    const accounts = await googleGet(token, url.toString());
    for (const account of accounts.accounts ?? []) {
      let locationPage: string | undefined;
      do {
        const lurl = new URL(`https://mybusinessbusinessinformation.googleapis.com/v1/${account.name}/locations`);
        lurl.searchParams.set("readMask", "name,title");
        lurl.searchParams.set("pageSize", "100");
        if (locationPage) lurl.searchParams.set("pageToken", locationPage);
        const locations = await googleGet(token, lurl.toString());
        for (const loc of locations.locations ?? []) {
          // The same profile can show under a person and a business group.
          if (!found.has(loc.name)) found.set(loc.name, { account: account.name, title: loc.title ?? "" });
        }
        locationPage = locations.nextPageToken;
      } while (locationPage);
    }
    accountPage = accounts.nextPageToken;
  } while (accountPage);

  if (found.size === 0) throw new Error("This Google account manages no Business Profile");
  const all = [...found].map(([loc, { account, title }]) => ({ path: `${account}/${loc}`, title }));
  if (all.length > 1) {
    throw new Error(
      `This Google account manages ${all.length} Business Profiles - set GOOGLE_BUSINESS_LOCATION to one of: ` +
        all.map((l) => `${l.path} (${l.title})`).join(", "),
    );
  }
  return all[0].path;
}

async function sync(cfg: GoogleConfig) {
  const supabase = serviceClient();
  const startedAt = new Date().toISOString();
  try {
    const token = await accessToken(cfg);
    const location = await findLocation(token, cfg);

    // The profile's name and its Google Maps / "write a review" links. Not
    // needed for the reviews, so a failure here keeps the last ones.
    let profile: { title?: string; metadata?: { mapsUri?: string; newReviewUri?: string } } | null = null;
    try {
      const lid = location.split("/").slice(2).join("/"); // locations/<id>
      profile = await googleGet(token, `https://mybusinessbusinessinformation.googleapis.com/v1/${lid}?readMask=title,metadata`);
    } catch (e) {
      console.error("google-reviews-sync: profile details", errorMessage(e));
    }

    const rows: GoogleReviewRow[] = [];
    let average: number | null = null;
    let total = 0;
    let complete = false;
    let pageToken: string | undefined;
    for (let page = 0; page < MAX_PAGES; page++) {
      const url = new URL(`https://mybusiness.googleapis.com/v4/${location}/reviews`);
      url.searchParams.set("pageSize", "50");
      url.searchParams.set("orderBy", "updateTime desc");
      if (pageToken) url.searchParams.set("pageToken", pageToken);
      const body = await googleGet(token, url.toString());
      if (page === 0) {
        average = typeof body.averageRating === "number" ? body.averageRating : null;
        total = Number(body.totalReviewCount) || 0;
      }
      for (const r of (body.reviews ?? []) as GoogleApiReview[]) {
        const row = reviewRow(r, startedAt);
        if (row) rows.push(row);
      }
      pageToken = body.nextPageToken;
      if (!pageToken) {
        complete = true;
        break;
      }
    }

    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await supabase.from("google_reviews").upsert(rows.slice(i, i + 500), { onConflict: "review_id" });
      if (error) throw error;
    }
    // Reviews this run didn't see were deleted on Google. Only after a full
    // read: past MAX_PAGES the oldest simply weren't fetched.
    if (complete) {
      const { error } = await supabase.from("google_reviews").delete().lt("synced_at", startedAt);
      if (error) throw error;
    }

    const summary = {
      id: true,
      location,
      business_name: profile?.title ?? undefined,
      average_rating: average,
      total_reviews: total,
      maps_url: profile?.metadata?.mapsUri ?? undefined,
      write_review_url: profile?.metadata?.newReviewUri ?? undefined,
      synced_at: new Date().toISOString(),
      last_error: null,
      last_error_at: null,
    };
    const { error } = await supabase.from("google_review_summary").upsert(summary, { onConflict: "id" });
    if (error) throw error;

    return { location, businessName: profile?.title ?? null, averageRating: average, totalReviews: total, saved: rows.length, complete };
  } catch (e) {
    const message = errorMessage(e);
    console.error("google-reviews-sync failed", message);
    // The home page keeps the reviews it has. Admins hear about it once,
    // when it first stops working, not every 3 hours.
    const { data: before } = await supabase.from("google_review_summary").select("last_error").eq("id", true).maybeSingle();
    await supabase
      .from("google_review_summary")
      .upsert({ id: true, last_error: message.slice(0, 1000), last_error_at: new Date().toISOString() }, { onConflict: "id" });
    if (!before?.last_error) {
      await notifyAllAdmins(supabase, {
        type: "google_reviews_sync_failed",
        title: "Google reviews aren't updating",
        body: `The home page still shows the reviews it had, but new ones won't appear until this is fixed. Google said: ${message.slice(0, 300)}`,
        link: "/admin",
      });
    }
    throw e;
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const byCron = isServiceRoleCall(req);
    if (!byCron) {
      const userId = await getCallerUserId(req);
      if (!userId) return jsonResponse({ error: "Please sign in again" }, 401);
      if (!(await isAdmin(serviceClient(), userId))) return jsonResponse({ error: "Admins only" }, 403);
    }

    const cfg = googleConfig();
    if (!cfg) {
      return jsonResponse({ skipped: true, reason: "Google reviews aren't set up yet (GOOGLE_OAUTH_* secrets)" });
    }

    if (byCron && typeof EdgeRuntime !== "undefined") {
      EdgeRuntime.waitUntil(sync(cfg).catch(() => {}));
      return jsonResponse({ started: true }, 202);
    }
    return jsonResponse(await sync(cfg));
  } catch (e) {
    return jsonResponse({ error: errorMessage(e) }, 500);
  }
});
