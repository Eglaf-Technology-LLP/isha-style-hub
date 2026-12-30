// The guest checkout session is shared by every tab of the site, so a tab on
// another page must not end it while one is at checkout: the order would then
// be sent signed out and refused ("row-level security policy for table
// orders", 30 Dec 2026). Each checkout tab holds a shared browser lock; the
// browser lets go of it by itself when the tab closes or crashes.
const LOCK = "allboutiqs-checkout-open";

const locks = () => (typeof navigator === "undefined" ? undefined : navigator.locks);

// This tab's last hold, settled once the browser has really let go of it.
let lastHold: Promise<unknown> = Promise.resolve();
let wasAtCheckout = false;

// Marks this tab as being at checkout, until the returned function is called.
export function holdCheckout(): () => void {
  wasAtCheckout = true;
  let release = () => {};
  const left = new Promise<void>((resolve) => {
    release = resolve;
  });
  const hold = locks()?.request(LOCK, { mode: "shared" }, () => left);
  if (hold) lastHold = hold.catch(() => {});
  return release;
}

// Runs `end` only if no tab is at checkout. An old browser without locks
// can't tell, so there only a tab that was at checkout itself may do it.
export async function whenNoCheckoutOpen(end: () => Promise<void>): Promise<void> {
  const manager = locks();
  if (!manager) {
    if (wasAtCheckout) await end();
    return;
  }
  await lastHold;
  await manager.request(LOCK, { ifAvailable: true }, async (lock) => {
    if (lock) await end();
  });
}
