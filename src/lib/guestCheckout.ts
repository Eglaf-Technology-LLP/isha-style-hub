import { useQuery } from '@tanstack/react-query';
import { create } from 'zustand';
import { isGuestUser, parseIdentifier, toE164 } from './auth';
import { readPending } from './pendingPayment';
import { supabase } from './supabase';

// Checkout without signing in - the website's (Stage-allboutiqs.com-Main
// src/lib/guestCheckout.ts, client 15 Dec 2026 point 1; on the live website
// too since 17 Dec 2026).
//
// The shopper checks out in a short-lived guest session (Supabase anonymous
// sign-in): nothing about the order itself changes. Once it is placed, the
// guest-checkout edge function moves it into the account with this email
// (else this mobile number, else a new account; email first since 17 Dec
// 2026) and saves the address there, without signing anyone in. The guest
// session then ends. My orders opens with the email or mobile + a code.

export { isGuestUser };

// Does the server take orders without sign-in? Its guest-checkout migration
// (20261216100000) adds platform_settings.guest_cod_enabled: a server
// without it answers "column does not exist", and the app asks for sign-in
// first, as before. codEnabled: Cash on Delivery without signing in (on
// since 17 Dec 2026; an admin can switch it off, and the database checks it
// too).
export interface GuestCheckoutSupport {
  available: boolean;
  codEnabled: boolean;
}

async function fetchGuestCheckout(): Promise<GuestCheckoutSupport> {
  const { data, error } = await supabase
    .from('platform_settings')
    .select('guest_cod_enabled')
    .limit(1)
    .maybeSingle();
  if (error) {
    if (error.code === '42703' || /does not exist/i.test(error.message))
      return { available: false, codEnabled: false };
    // Network trouble: asked again (react-query retries), never guessed.
    throw error;
  }
  return {
    available: true,
    codEnabled: !!(data as { guest_cod_enabled?: boolean } | null)
      ?.guest_cod_enabled,
  };
}

export const guestCheckoutQuery = {
  queryKey: ['guest-checkout'],
  queryFn: fetchGuestCheckout,
  staleTime: 5 * 60_000,
};

export const useGuestCheckout = () => useQuery(guestCheckoutQuery);

// The checkout's mobile number and email must be real: the account is found
// by them. null when both are fine.
export function guestContactProblem(
  email: string,
  phone: string,
): string | null {
  const mobile = toE164(phone);
  if (!mobile || !/^\+91[6-9]\d{9}$/.test(mobile))
    return 'Please enter a valid 10-digit mobile number.';
  if (parseIdentifier(email)?.kind !== 'email')
    return 'Please enter a valid email address.';
  return null;
}

// Which of the details typed at checkout the account the order went to has
// (guest-checkout "attach"): the order-placed screen names it, so the
// shopper signs in with the right one (website 9085898, 17 Dec 2026).
export type GuestVia = 'email' | 'mobile' | 'both';

export interface GuestPlaced {
  orderId: string;
  email: string;
  phone: string;
  via?: GuestVia | null;
}

// A guest's placed order, for its order-placed screen (this app run only).
// handingOver: the order still waits to go to the account - the guest
// session is kept for it.
interface GuestPlacedState {
  placed: GuestPlaced | null;
  handingOver: string | null;
}

export const useGuestPlaced = create<GuestPlacedState>(() => ({
  placed: null,
  handingOver: null,
}));

export const keepGuestPlaced = (p: GuestPlaced) =>
  useGuestPlaced.setState({ placed: p, handingOver: p.orderId });

// Session for the order: the signed-in account's, or a new guest one (or
// the guest one from a try a moment ago). The buyer's user id, or an error
// to show.
export async function checkoutSession(): Promise<{
  userId: string | null;
  error: string | null;
}> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (session?.user) return { userId: session.user.id, error: null };
  const { data, error } = await supabase.auth.signInAnonymously();
  if (error || !data.user) {
    console.warn('[AllBoutiqs] guest checkout session', error?.message);
    return {
      userId: null,
      error: /rate limit|too many/i.test(error?.message ?? '')
        ? 'Too many tries from this connection. Please wait a few minutes, or sign in.'
        : "Couldn't start the checkout. Please try again, or sign in.",
    };
  }
  return { userId: data.user.id, error: null };
}

const wait = (ms: number) =>
  new Promise<void>(resolve => setTimeout(resolve, ms));

// The function's {error} body (supabase-js hides a non-2xx body behind
// error.context).
async function invokeErrorText(error: unknown): Promise<string> {
  try {
    const body = await (error as any)?.context?.json?.();
    if (body?.error) return String(body.error);
  } catch {
    // no JSON body (network failure)
  }
  return String((error as any)?.message ?? error);
}

// Ends the guest session on this phone, unless an online payment is still
// being finished with it or a placed order still waits to be handed over.
export async function endGuestSession() {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const user = session?.user;
  if (!user || !isGuestUser(user)) return;
  if (useGuestPlaced.getState().handingOver) return;
  if (await readPending(user.id)) return;
  await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
}

// Moves the placed order into the shopper's account, then ends the guest
// session on this phone. A few tries (an online payment can take a moment
// to show as paid); if all fail, the server's sweep (every 10 minutes)
// hands it over instead. Never blocks the order-placed screen. Returns
// which detail the account has, or null when not known.
export async function handOverGuestOrder(
  orderId: string,
): Promise<GuestVia | null> {
  let via: GuestVia | null = null;
  try {
    for (let attempt = 0; attempt < 4; attempt++) {
      const { data, error } = await supabase.functions.invoke(
        'guest-checkout',
        { body: { action: 'attach', orderId } },
      );
      if (!error && data?.ok) {
        via = (data.via as GuestVia | null) ?? null;
        break;
      }
      if (error) {
        const text = await invokeErrorText(error);
        console.warn('[AllBoutiqs] guest order hand-over', text);
        // Already handed over, or not this session's: nothing to retry.
        if (/not found|not a guest/i.test(text)) break;
      }
      await wait(2500 * (attempt + 1));
    }
  } finally {
    const st = useGuestPlaced.getState();
    useGuestPlaced.setState({
      handingOver: st.handingOver === orderId ? null : st.handingOver,
      placed:
        st.placed?.orderId === orderId && via
          ? { ...st.placed, via }
          : st.placed,
    });
    await endGuestSession();
  }
  return via;
}
