import { useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Loader2 } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useAdmin } from "@/hooks/useAdmin";
import { StatementPanel } from "@/components/StatementDownload";
import logo from "@/assets/logo.png";

const BACK_TO = "/admin?tab=vendor-payouts";

// Admin > Payouts > Download Statement, on its own page (/admin/statement)
// instead of a pop-up (user, 4 Dec 2026). One boutique or all.
export default function AdminStatement() {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { isAdmin, loading: adminLoading } = useAdmin();

  // Only admins; everyone else goes to /admin (sign in / access denied).
  useEffect(() => {
    if (authLoading || adminLoading) return;
    if (!user || !isAdmin) navigate("/admin", { replace: true });
  }, [authLoading, adminLoading, user, isAdmin, navigate]);

  if (authLoading || adminLoading || !isAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-muted/30">
      <header className="sticky top-0 z-40 border-b border-border bg-card">
        <div className="container mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4">
          <Link to={BACK_TO} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" /> Payouts
          </Link>
          <img src={logo} alt="AllBoutiqs" className="hidden h-8 sm:block" />
          <span className="w-16" />
        </div>
      </header>
      <main className="container mx-auto max-w-7xl px-4 py-6">
        <h1 className="mb-4 text-2xl font-serif font-bold">Download statement</h1>
        <div className="rounded-lg border border-border bg-card p-4 sm:p-6">
          <StatementPanel admin />
        </div>
      </main>
    </div>
  );
}
