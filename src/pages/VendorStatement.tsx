import { useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Loader2 } from "lucide-react";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { useVendor } from "@/hooks/useVendor";
import { StatementPanel } from "@/components/StatementDownload";

const BACK_TO = "/vendor?tab=payouts";

// The boutique's Payouts > Download Statement, on its own page
// (/vendor/statement) instead of a pop-up (user, 4 Dec 2026). Only this
// boutique's own data.
export default function VendorStatement() {
  const navigate = useNavigate();
  const { vendor, loading, signedOut } = useVendor();

  // Same rules as the dashboard: sign up first, then wait for approval.
  // Signing out: the Home page opens instead (useVendor's signedOut).
  useEffect(() => {
    if (loading || signedOut) return;
    if (!vendor) navigate("/sell-with-us", { replace: true });
    else if (vendor.status !== "approved") navigate("/vendor/pending", { replace: true });
  }, [loading, signedOut, vendor, navigate]);

  if (loading || !vendor || vendor.status !== "approved") {
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <div className="flex justify-center items-center py-40">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container mx-auto max-w-7xl px-4 py-6">
        <Link to={BACK_TO} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> Payouts
        </Link>
        <h1 className="mt-3 mb-4 text-2xl font-serif font-bold">Download statement</h1>
        <div className="rounded-lg border border-border bg-card p-4 sm:p-6">
          <StatementPanel vendorId={vendor.id} />
        </div>
      </main>
      <Footer />
    </div>
  );
}
