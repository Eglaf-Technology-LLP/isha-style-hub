import { supabase } from "@/integrations/supabase/client";
import { invokeEdgeFunction } from "@/lib/invokeEdgeFunction";
import { parseIdentifier, toE164 } from "@/lib/authIdentifier";

// Checkout without signing in (client, 15 Dec 2026, point 1 URGENT).
//
// The shopper checks out in a short-lived guest session (Supabase anonymous
// sign-in): nothing about the order itself changes. Once it is placed, the
// guest-checkout edge function moves it into the account with this
// mobile number (else a new account with it; never by email since 29 Dec
// 2026) and saves the address there, without signing anyone in. The guest
// session then ends. My Orders opens with the mobile number + a code.

// The checkout's mobile number and email must be real: the account is found
// by the mobile number, and the order emails go to the email. null when both are fine.
export function guestContactProblem(email: string, phone: string): string | null {
  const mobile = toE164(phone);
  if (!mobile || !/^\+91[6-9]\d{9}$/.test(mobile)) return "Please enter a valid 10-digit mobile number.";
  if (parseIdentifier(email)?.kind !== "email") return "Please enter a valid email address.";
  return null;
}

// Which of the details typed at checkout the account the order went to has
// (guest-checkout "attach"): the order-placed page names it, so the shopper
// signs in with the right one (user, 17 Dec 2026).
export type GuestVia = "email" | "mobile" | "both";

// The order-placed page for a guest, kept for this tab only: once the guest
// session ends the order can't be read from here, so a refresh shows this.
export interface GuestPlaced {
  orderId: string;
  email: string;
  phone: string;
  via?: GuestVia;
}

const KEY = "allboutiqs-guest-order-placed";

export function saveGuestPlaced(p: GuestPlaced) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // Storage blocked: the page still shows the order until it is closed.
  }
}

export function readGuestPlaced(orderId: string | null): GuestPlaced | null {
  if (!orderId) return null;
  try {
    const p = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as GuestPlaced | null;
    return p?.orderId === orderId ? p : null;
  } catch {
    return null;
  }
}

// Session for the order: the signed-in account's, or a new guest one.
// Returns the buyer's user id, or an error to show.
export async function checkoutSession(): Promise<{ userId: string | null; error: string | null }> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (session?.user) return { userId: session.user.id, error: null };
  const { data, error } = await supabase.auth.signInAnonymously();
  if (error || !data.user) {
    console.error("Guest checkout session failed:", error?.message);
    return {
      userId: null,
      error: /rate limit|too many/i.test(error?.message ?? "")
        ? "Too many tries from this connection. Please wait a few minutes, or sign in."
        : "Couldn't start the checkout. Please try again, or sign in.",
    };
  }
  return { userId: data.user.id, error: null };
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Moves the placed order into the shopper's account, then ends the guest
// session on this device. A few tries (an online payment can take a moment
// to show as paid); if all fail, the server's sweep (every 10 minutes) hands
// it over instead. Never blocks the order-placed page. Returns which detail
// the account has (also kept for a refresh), or null when not known.
export async function handOverGuestOrder(orderId: string): Promise<GuestVia | null> {
  let via: GuestVia | null = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    const { data, errorMessage } = await invokeEdgeFunction<{ ok: boolean; waiting?: boolean; via?: GuestVia | null }>(
      "guest-checkout",
      { action: "attach", orderId },
    );
    if (data?.ok) {
      via = data.via ?? null;
      break;
    }
    if (errorMessage) {
      console.error("Guest order hand-over failed:", errorMessage);
      // Already handed over, or not this session's: nothing to retry.
      if (/not found|not a guest/i.test(errorMessage)) break;
    }
    await wait(2500 * (attempt + 1));
  }
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (session?.user?.is_anonymous) await supabase.auth.signOut({ scope: "local" });
  const kept = readGuestPlaced(orderId);
  if (kept && via) saveGuestPlaced({ ...kept, via });
  return via;
}
