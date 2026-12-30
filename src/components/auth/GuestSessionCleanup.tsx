import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { isGuestUser, useAuth } from "@/hooks/useAuth";
import { holdCheckout, whenNoCheckoutOpen } from "@/lib/checkoutTabs";
import { readPendingPayment } from "@/lib/pendingPayment";

// Checkout without sign-in uses a short-lived guest session for the order
// only. Once the shopper leaves checkout it has no use: it ends here, on
// this device only. Kept while any tab is still at checkout (all tabs share
// the session), and while an online payment is still being finished
// (checkout asks the server how it ended after a reload). A placed order the
// page never handed to the account is handed over by the server's sweep.
export function GuestSessionCleanup() {
  const { sessionUser, isGuest } = useAuth();
  const { pathname } = useLocation();
  const atCheckout = /^\/checkout\/?$/i.test(pathname);

  useEffect(() => (atCheckout ? holdCheckout() : undefined), [atCheckout]);

  useEffect(() => {
    if (!isGuest || !sessionUser || atCheckout) return;
    if (readPendingPayment(sessionUser.id)) return;
    void whenNoCheckoutOpen(async () => {
      // Read again: the shopper may have signed in to an account meanwhile.
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (isGuestUser(session?.user)) await supabase.auth.signOut({ scope: "local" });
    });
  }, [isGuest, sessionUser, atCheckout, pathname]);
  return null;
}
