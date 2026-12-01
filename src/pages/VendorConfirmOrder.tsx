import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Loader2, ShoppingBag } from "lucide-react";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { InlineSignInForm } from "@/components/auth/InlineSignInForm";
import { useAuth } from "@/hooks/useAuth";
import { useAdmin } from "@/hooks/useAdmin";
import { useVendor } from "@/hooks/useVendor";
import { supabase } from "@/integrations/supabase/client";
import { invokeEdgeFunction } from "@/lib/invokeEdgeFunction";

// Where the "Confirm order" button of a boutique's new-order email lands
// (client, 1 Dec 2026). It never confirms anything itself: only the Confirm
// order button in the Seller Dashboard does (client, 27 Nov 2026).
//   - the order's boutique signed in -> Seller Dashboard Orders, the order
//     highlighted (as from a notification)
//   - an admin / super admin signed in -> Admin Orders, highlighted
//   - nobody signed in -> sign in here, then as above
//   - another boutique signed in -> say so, with Sign out
// ?vo=<boutique order id> from new emails; ?token= from emails sent before
// 1 Dec (accept-vendor-order turns it into the order id).

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function VendorConfirmOrder() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { user, loading: authLoading, signOut } = useAuth();
  const { isAdmin, loading: adminLoading } = useAdmin();
  const { vendor, loading: vendorLoading } = useVendor();
  const [vendorOrderId, setVendorOrderId] = useState<string | null>(() => {
    const vo = params.get("vo");
    return vo && UUID_RE.test(vo) ? vo : null;
  });
  const [problem, setProblem] = useState<string | null>(null);
  const [notYours, setNotYours] = useState(false);

  // An old email's token: which order it was about.
  useEffect(() => {
    if (vendorOrderId) return;
    const token = params.get("token");
    if (!token) {
      setProblem("This link isn't complete. Open your orders from the Seller Dashboard.");
      return;
    }
    invokeEdgeFunction<{ vendor_order_id?: string }>("accept-vendor-order", { token }).then(({ data }) => {
      if (data?.vendor_order_id) setVendorOrderId(data.vendor_order_id);
      else setProblem("This link isn't valid any more. Open your orders from the Seller Dashboard.");
    });
  }, [params, vendorOrderId]);

  // Signed in: on to the right orders page.
  useEffect(() => {
    if (!vendorOrderId || !user || authLoading || adminLoading || vendorLoading) return;
    let cancelled = false;
    (async () => {
      // Readable only by its boutique, an admin or the customer (RLS).
      const { data: part } = await supabase.from("vendor_orders").select("id, vendor_id").eq("id", vendorOrderId).maybeSingle();
      if (cancelled) return;
      if (part && vendor && vendor.id === part.vendor_id) {
        navigate(`/vendor?tab=orders&focus=${vendorOrderId}`, { replace: true });
      } else if (isAdmin) {
        navigate(`/admin?tab=orders&focus=${vendorOrderId}`, { replace: true });
      } else {
        setNotYours(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [vendorOrderId, user, authLoading, adminLoading, vendorLoading, vendor, isAdmin, navigate]);

  const waiting = !problem && (authLoading || (!!user && !notYours));

  return (
    <div className="min-h-screen bg-background">
      <Header variant="seller" />
      <main className="store-container py-16">
        <div className="mx-auto max-w-md border border-border bg-background p-8">
          {problem ? (
            <>
              <h1 className="font-serif text-3xl">Couldn't open this order</h1>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{problem}</p>
              <button
                type="button"
                onClick={() => navigate("/vendor?tab=orders")}
                className="mt-6 h-11 w-full bg-primary text-[11px] font-medium uppercase tracking-[0.2em] text-primary-foreground hover:bg-primary/90"
              >
                Open Seller Dashboard
              </button>
            </>
          ) : waiting ? (
            <div className="flex justify-center py-10">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : notYours ? (
            <>
              <h1 className="font-serif text-3xl">This order is for another account</h1>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                You're signed in as {user?.email || user?.phone || "another account"}, which isn't this order's boutique.
                Sign out, then sign in with the boutique's account to see and confirm the order.
              </p>
              <button
                type="button"
                onClick={async () => {
                  await signOut();
                  setNotYours(false);
                }}
                className="mt-6 h-11 w-full bg-primary text-[11px] font-medium uppercase tracking-[0.2em] text-primary-foreground hover:bg-primary/90"
              >
                Sign out
              </button>
            </>
          ) : (
            <>
              <ShoppingBag className="mb-4 h-8 w-8 text-gold" strokeWidth={1.5} />
              <h1 className="font-serif text-3xl">Sign in to see the order</h1>
              <p className="mb-6 mt-2 text-sm leading-relaxed text-muted-foreground">
                Sign in with your boutique's account. The order opens in your Seller Dashboard, where you can confirm it.
              </p>
              <InlineSignInForm variant="staff" audience="seller" />
            </>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
}
