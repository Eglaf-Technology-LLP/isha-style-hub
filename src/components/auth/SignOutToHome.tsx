import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { isGuestUser } from "@/hooks/useAuth";

// After signing out, wherever it happens (header menu, account page, admin,
// warehouse, the consent screen, or another tab), the Home page opens
// (client corrections, 15 Nov 2026, 2.1.2 b). Replaces the history entry,
// so Back doesn't return to a signed-in page.
// A checkout-without-sign-in session ending is not a sign-out: the shopper
// stays on the order-placed page.
export function SignOutToHome() {
  const navigate = useNavigate();
  useEffect(() => {
    let wasGuest = false;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") {
        if (!wasGuest) navigate("/", { replace: true });
        wasGuest = false;
        return;
      }
      wasGuest = isGuestUser(session?.user);
    });
    return () => subscription.unsubscribe();
  }, [navigate]);
  return null;
}
