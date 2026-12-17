import AsyncStorage from '@react-native-async-storage/async-storage';

// An online payment that was started and not seen to finish (the app was
// closed while Razorpay was open). Checkout asks the server how it ended.
// Its own module so the session code can read it at start-up (a guest
// checkout session is kept while a payment is open) without loading
// checkout.

const PENDING_KEY = 'allboutiqs:pending-payment';

export interface Pending {
  orderId: string;
  // The buyer: the account, or the checkout-without-sign-in session.
  userId: string;
  buyNow: boolean;
  startedAt: number;
}

export const savePending = (p: Pending) =>
  AsyncStorage.setItem(PENDING_KEY, JSON.stringify(p)).catch(() => undefined);

export const clearPending = () =>
  AsyncStorage.removeItem(PENDING_KEY).catch(() => undefined);

export async function readPending(userId: string): Promise<Pending | null> {
  try {
    const p = JSON.parse(
      (await AsyncStorage.getItem(PENDING_KEY)) ?? 'null',
    ) as Pending | null;
    return p && p.userId === userId && Date.now() - p.startedAt < 60 * 60_000
      ? p
      : null;
  } catch {
    return null;
  }
}
