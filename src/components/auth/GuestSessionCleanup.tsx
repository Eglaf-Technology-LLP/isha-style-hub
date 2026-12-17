import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { readPendingPayment } from "@/lib/pendingPayment";

// Checkout without sign-in uses a short-lived guest session for the order
// only. Once the shopper leaves checkout it has no use: it ends here, on
// this device only. Kept while an online payment is still being finished
// (checkout asks the server how it ended after a reload). A placed order the
// page never handed to the account is handed over by the server's sweep.
export function GuestSessionCleanup() {
  const { sessionUser, isGuest } = useAuth();
  const { pathname } = useLocation();
  useEffect(() => {
    if (!isGuest || !sessionUser || pathname === "/checkout") return;
    if (readPendingPayment(sessionUser.id)) return;
    void supabase.auth.signOut({ scope: "local" });
  }, [isGuest, sessionUser, pathname]);
  return null;
}
