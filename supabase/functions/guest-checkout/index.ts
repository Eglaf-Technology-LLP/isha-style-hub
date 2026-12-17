import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { corsHeaders, errorMessage, getCaller, jsonResponse, serviceClient } from "../_shared/auth.ts";

// Checkout without the Sign-in page (client, 15 Dec 2026, point 1).
//
// A shopper who isn't signed in places the order from a temporary anonymous
// session (see supabase/migrations/20261216100000_guest_checkout.sql). Once
// it is placed, this moves it into their real account - the one with that
// email first, else that mobile number, else a new account made with both
// (email first since 17 Dec 2026: guest_checkout_account) -
// without signing them in. They open it later in My Orders with an OTP.
//
// {action: "attach", orderId} - from the checkout page, with the guest
//   session's own token, right after the order is placed. Answers {ok, via}:
//   which of the details typed at checkout the account has - "email",
//   "mobile" or "both" (a new account has both) - so the order-placed page
//   says what to sign in with (user, 17 Dec 2026: show the account it went
//   to, mobile or email). Only the typed email / mobile number is shown,
//   never the account's other details. This does tell the guest whether
//   that email or mobile number already had an account; the user accepted
//   that.
// {action: "sweep"} - cron (service role), every 10 minutes: placed guest
//   orders the page never handed over (closed early, or paid later through
//   the Razorpay webhook).

type Order = {
  id: string;
  user_id: string | null;
  customer_name: string | null;
  customer_email: string | null;
  customer_phone: string | null;
  payment_method: string;
  payment_status: string;
  order_status: string;
  guest_checkout: boolean;
  guest_attached_at: string | null;
};

const COLUMNS =
  "id, user_id, customer_name, customer_email, customer_phone, payment_method, payment_status, order_status, guest_checkout, guest_attached_at";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// The sweep leaves an order alone this long: the page is still handing it over.
const SWEEP_AFTER_MINUTES = 2;

const isPlaced = (o: Order) =>
  o.order_status !== "cancelled" && (o.payment_method === "cod" || o.payment_status === "paid");

// "+919876543210" from what was typed at checkout (10 digits, maybe with
// 0 / 91 / +91 in front), or null.
function indianMobile(raw: string | null): string | null {
  const ten = String(raw ?? "").replace(/\D/g, "").slice(-10);
  return /^[6-9]\d{9}$/.test(ten) ? `+91${ten}` : null;
}

function normalEmail(raw: string | null): string | null {
  const email = String(raw ?? "").trim().toLowerCase();
  return email.length <= 254 && EMAIL_RE.test(email) ? email : null;
}

function randomPassword(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}

function isServiceRoleCall(req: Request): boolean {
  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  try {
    return JSON.parse(atob((token.split(".")[1] ?? "").replace(/-/g, "+").replace(/_/g, "/"))).role === "service_role";
  } catch {
    return false;
  }
}

async function accountFor(supabase: SupabaseClient, phone: string | null, email: string | null): Promise<string | null> {
  const { data, error } = await supabase.rpc("guest_checkout_account", { _phone: phone, _email: email });
  if (error) throw error;
  return (data as string | null) ?? null;
}

type Via = "email" | "mobile" | "both";

// Which of the details typed at checkout the account has, or null.
async function viaFor(supabase: SupabaseClient, userId: string, order: Order): Promise<Via | null> {
  const { data, error } = await supabase.auth.admin.getUserById(userId);
  if (error || !data.user) return null;
  const email = normalEmail(order.customer_email);
  const phone = indianMobile(order.customer_phone);
  // auth.users keeps mobile numbers as digits without "+" (919876543210).
  const byEmail = !!email && (data.user.email ?? "").toLowerCase() === email;
  const byMobile = !!phone && (data.user.phone ?? "").replace(/\D/g, "") === phone.replace(/\D/g, "");
  return byEmail && byMobile ? "both" : byEmail ? "email" : byMobile ? "mobile" : null;
}

async function attach(supabase: SupabaseClient, order: Order): Promise<string> {
  if (order.guest_attached_at) return "already";
  const phone = indianMobile(order.customer_phone);
  const email = normalEmail(order.customer_email);
  if (!phone && !email) return "skipped";

  let userId = await accountFor(supabase, phone, email);
  let isNew = false;
  if (!userId) {
    // Neither the email nor the mobile number has an account: one is made
    // with both, ready for an OTP sign-in on either. A random password
    // nobody knows, as for every account made by a code
    // (auth-email-otp); they can set their own in My Account.
    const name = order.customer_name?.trim();
    const { data, error } = await supabase.auth.admin.createUser({
      phone: phone ?? undefined,
      email: email ?? undefined,
      phone_confirm: !!phone,
      email_confirm: !!email,
      password: randomPassword(),
      user_metadata: { ...(name ? { full_name: name } : {}), made_at_checkout: true },
    });
    if (error || !data.user) {
      // Made at the same moment by another request (a second tab, the sweep).
      userId = await accountFor(supabase, phone, email);
      if (!userId) throw error ?? new Error("Could not make the account");
    } else {
      userId = data.user.id;
      isNew = true;
    }
  }

  const { data: result, error } = await supabase.rpc("attach_guest_order", {
    _order_id: order.id,
    _user_id: userId,
    _new_account: isNew,
  });
  if (error) throw error;
  return String(result);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const supabase = serviceClient();
    const body = await req.json().catch(() => ({}));

    if (body?.action === "sweep") {
      if (!isServiceRoleCall(req)) return jsonResponse({ error: "Not allowed" }, 403);
      const before = new Date(Date.now() - SWEEP_AFTER_MINUTES * 60_000).toISOString();
      const { data: orders, error } = await supabase
        .from("orders")
        .select(COLUMNS)
        .eq("guest_checkout", true)
        .is("guest_attached_at", null)
        .neq("order_status", "cancelled")
        .or("payment_method.eq.cod,payment_status.eq.paid")
        .lt("created_at", before)
        .order("created_at")
        .limit(100);
      if (error) throw error;
      const summary: Record<string, number> & { errors: { order_id: string; error: string }[] } = { errors: [] };
      for (const order of (orders ?? []) as Order[]) {
        try {
          const outcome = await attach(supabase, order);
          summary[outcome] = (summary[outcome] ?? 0) + 1;
        } catch (e) {
          console.error("guest-checkout sweep", order.id, errorMessage(e));
          summary.errors.push({ order_id: order.id, error: errorMessage(e) });
        }
      }
      return jsonResponse(summary);
    }

    if (body?.action === "attach") {
      const caller = await getCaller(req);
      // Only the checkout session that placed the order hands it over.
      if (!caller?.isGuest) return jsonResponse({ error: "Not a guest checkout" }, 403);
      const orderId = typeof body.orderId === "string" ? body.orderId : "";
      const { data: order, error } = await supabase.from("orders").select(COLUMNS).eq("id", orderId).maybeSingle();
      if (error) throw error;
      if (!order || order.user_id !== caller.id || !order.guest_checkout) {
        return jsonResponse({ error: "Order not found" }, 404);
      }
      // Not placed (yet): the sweep takes it once the payment comes in.
      if (!isPlaced(order as Order)) return jsonResponse({ ok: false, waiting: true });
      await attach(supabase, order as Order);
      // The account it is in now (this call's, or the sweep's if it was first).
      const { data: after, error: afterError } = await supabase
        .from("orders")
        .select("user_id, guest_attached_at")
        .eq("id", orderId)
        .maybeSingle();
      if (afterError) throw afterError;
      const via =
        after?.guest_attached_at && after.user_id ? await viaFor(supabase, after.user_id, order as Order) : null;
      return jsonResponse({ ok: true, via });
    }

    return jsonResponse({ error: "Unknown action" }, 400);
  } catch (error) {
    console.error("guest-checkout error:", errorMessage(error));
    return jsonResponse({ error: errorMessage(error) }, 500);
  }
});
