import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// Sends one bell notice (a notifications row) as a push notification to
// every phone its owner is signed in on (push_tokens), through Firebase
// Cloud Messaging HTTP v1. Called only by the database - the
// push_new_notification trigger, through invoke_edge_function - with the
// service-role key (migration 20261130120000_push_tokens).
//
// Secret FIREBASE_SERVICE_ACCOUNT: Firebase console (project "allboutiqs")
// > Project settings > Service accounts > Generate new private key - the
// whole JSON file. Never commit it.
//
// The push carries the notice's id and link (data.notification_id,
// data.link_url); the app opens that order and marks the notice read
// (src/lib/push.ts, src/navigation.tsx). Android channel "order_updates" is
// created by the app (MainApplication.kt).

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

// verify_jwt has already checked the signature; this rejects any other
// (user) token.
function isServiceRoleCall(req: Request): boolean {
  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const payload = token.split(".")[1];
  if (!payload) return false;
  try {
    const claims = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
    return claims.role === "service_role";
  } catch {
    return false;
  }
}

interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

const b64url = (input: ArrayBuffer | string) => {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : new Uint8Array(input);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

// Google OAuth access token for FCM from the service account (a signed JWT
// swapped at Google's token endpoint). Kept while the function stays warm.
let cached: { token: string; exp: number } | null = null;

async function fcmAccessToken(sa: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cached && cached.exp - 60 > now) return cached.token;
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(
    JSON.stringify({
      iss: sa.client_email,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    }),
  );
  // PEM -> DER. Also accepts a key pasted with literal "\n" in it.
  const pem = sa.private_key.replace(/\\n/g, "\n").replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey(
    "pkcs8",
    der,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${header}.${claims}`));
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${header}.${claims}.${b64url(sig)}`,
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.access_token) {
    throw new Error(`Google token ${res.status}: ${JSON.stringify(body)}`);
  }
  cached = { token: body.access_token, exp: now + Number(body.expires_in ?? 3600) };
  return cached.token;
}

// A token FCM will never deliver to again (app uninstalled, token replaced).
function isDeadToken(status: number, err: { error?: { message?: string; details?: { errorCode?: string }[] } }) {
  const code = err.error?.details?.find((d) => d.errorCode)?.errorCode;
  return code === "UNREGISTERED" || (status === 400 && /registration token/i.test(err.error?.message ?? ""));
}

serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (!isServiceRoleCall(req)) return json({ error: "Forbidden" }, 403);

  const raw = Deno.env.get("FIREBASE_SERVICE_ACCOUNT");
  if (!raw) {
    console.error("send-push: FIREBASE_SERVICE_ACCOUNT is not set");
    return json({ error: "Push is not configured" }, 500);
  }
  let sa: ServiceAccount;
  try {
    sa = JSON.parse(raw);
  } catch {
    console.error("send-push: FIREBASE_SERVICE_ACCOUNT is not valid JSON");
    return json({ error: "Push is not configured" }, 500);
  }

  const { notification_id } = await req.json().catch(() => ({}));
  if (typeof notification_id !== "string") return json({ error: "notification_id required" }, 400);

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  const { data: n } = await supabase
    .from("notifications")
    .select("id, user_id, title, body, link_url")
    .eq("id", notification_id)
    .maybeSingle();
  if (!n) return json({ sent: 0, reason: "notice not found" });

  const [{ data: tokens }, { count: unread }] = await Promise.all([
    supabase.from("push_tokens").select("token").eq("user_id", n.user_id),
    supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", n.user_id)
      .is("read_at", null),
  ]);
  if (!tokens?.length) return json({ sent: 0, reason: "no phones" });

  let access: string;
  try {
    access = await fcmAccessToken(sa);
  } catch (e) {
    console.error("send-push:", (e as Error).message);
    return json({ error: "Could not sign in to Firebase" }, 502);
  }

  const url = `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`;
  let sent = 0;
  const dead: string[] = [];
  await Promise.all(
    tokens.map(async ({ token }) => {
      const res = await fetch(url, {
        method: "POST",
        headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          message: {
            token,
            notification: { title: n.title, ...(n.body ? { body: n.body } : {}) },
            data: { notification_id: n.id, link_url: n.link_url ?? "" },
            android: { priority: "HIGH", notification: { channel_id: "order_updates" } },
            apns: { payload: { aps: { sound: "default", badge: unread ?? 0 } } },
          },
        }),
      });
      if (res.ok) {
        sent++;
        return;
      }
      const err = await res.json().catch(() => ({}));
      if (isDeadToken(res.status, err)) dead.push(token);
      else console.error("send-push: FCM", res.status, JSON.stringify(err));
    }),
  );

  if (dead.length) await supabase.from("push_tokens").delete().in("token", dead);
  return json({ sent, removed: dead.length });
});
