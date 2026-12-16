import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { lazy, Suspense } from "react";
import { Loader2 } from "lucide-react";
// The shop's browsing pages are in the first download; everything else
// (admin, boutique dashboard, warehouse, checkout, account, policies) is
// fetched only when someone opens it - a shopper used to download the whole
// admin panel before the home page could show (29 Nov 2026).
import Index from "./pages/Index";
import ProductDetail from "./pages/ProductDetail";
import Category from "./pages/Category";
import StorePage from "./pages/StorePage";
import Boutiques from "./pages/Boutiques";
const Admin = lazy(() => import("./pages/Admin"));
const Checkout = lazy(() => import("./pages/Checkout"));
const OrderHistory = lazy(() => import("./pages/OrderHistory"));
const Wishlist = lazy(() => import("./pages/Wishlist"));
const Account = lazy(() => import("./pages/Account"));
const SellWithUs = lazy(() => import("./pages/SellWithUs"));
const VendorPending = lazy(() => import("./pages/VendorPending"));
const VendorConfirmOrder = lazy(() => import("./pages/VendorConfirmOrder"));
const VendorDashboard = lazy(() => import("./pages/VendorDashboard"));
const VendorProductEditor = lazy(() => import("./pages/VendorProductEditor"));
const AdminProductEditor = lazy(() => import("./pages/AdminProductEditor"));
const AdminStatement = lazy(() => import("./pages/AdminStatement"));
const VendorStatement = lazy(() => import("./pages/VendorStatement"));
const Warehouse = lazy(() => import("./pages/Warehouse"));
const PrivacyPolicy = lazy(() => import("./pages/legal/PrivacyPolicy"));
const SellerTerms = lazy(() => import("./pages/legal/SellerTerms"));
const CustomerTerms = lazy(() => import("./pages/legal/CustomerTerms"));
const ShippingPolicy = lazy(() => import("./pages/legal/ShippingPolicy"));
const ReturnRefundPolicy = lazy(() => import("./pages/legal/ReturnRefundPolicy"));
const AboutUs = lazy(() => import("./pages/info/AboutUs"));
const ContactUs = lazy(() => import("./pages/info/ContactUs"));
const Faq = lazy(() => import("./pages/info/Faq"));
import { ConsentGate } from "./components/auth/ConsentGate";
import { LEGAL_PATHS } from "./lib/legal";
import NotFound from "./pages/NotFound";
import { CompareDrawer } from "./components/ProductComparison";
import { StaffOnlyGate } from "./components/StaffOnlyGate";
import { ScrollToTop } from "./components/ScrollToTop";
import { MetaPixelPageViews } from "./components/MetaPixelPageViews";
import { SignOutToHome } from "./components/auth/SignOutToHome";
import { GuestSessionCleanup } from "./components/auth/GuestSessionCleanup";

const queryClient = new QueryClient();

// Checkout is a step away once something is in the bag: fetch its code in
// the background after the first page has loaded, so "Checkout" opens at once.
if (typeof window !== "undefined") {
  const prefetch = () => void import("./pages/Checkout").catch(() => {});
  window.addEventListener("load", () => setTimeout(prefetch, 3000), { once: true });
}

const pageLoading = (
  <div className="flex min-h-screen items-center justify-center bg-background">
    <Loader2 className="h-6 w-6 animate-spin text-primary" />
  </div>
);

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        {/* Outside the staff gate, which swaps its children for a spinner
            while the role loads. */}
        <ScrollToTop />
        <MetaPixelPageViews />
        <SignOutToHome />
        <GuestSessionCleanup />
        <StaffOnlyGate>
          <ConsentGate />
          <Suspense fallback={pageLoading}>
            <Routes>
              <Route path="/" element={<Index />} />
              <Route path="/product/:handle" element={<ProductDetail />} />
              <Route path="/category/:slug" element={<Category />} />
              <Route path="/checkout" element={<Checkout />} />
              <Route path="/orders" element={<OrderHistory />} />
              <Route path="/wishlist" element={<Wishlist />} />
              {/* Rewards and membership (AllBoutiqs Insider) are hidden from
                  shoppers for now - pages/Rewards.tsx and pages/Membership.tsx are
                  kept for when they come back. */}
              <Route path="/rewards" element={<Navigate to="/" replace />} />
              <Route path="/membership" element={<Navigate to="/" replace />} />
              <Route path="/account" element={<Account />} />
              <Route path="/admin" element={<Admin />} />
              <Route path="/admin/products/new" element={<AdminProductEditor />} />
              <Route path="/admin/products/:id" element={<AdminProductEditor />} />
              <Route path="/admin/statement" element={<AdminStatement />} />
              <Route path="/sell-with-us" element={<SellWithUs />} />
              <Route path="/vendor/pending" element={<VendorPending />} />
              <Route path="/vendor/confirm-order" element={<VendorConfirmOrder />} />
              <Route path="/vendor" element={<VendorDashboard />} />
              <Route path="/vendor/products/new" element={<VendorProductEditor />} />
              <Route path="/vendor/products/:id" element={<VendorProductEditor />} />
              <Route path="/vendor/statement" element={<VendorStatement />} />
              <Route path="/store/:slug" element={<StorePage />} />
              <Route path="/boutiques" element={<Boutiques />} />
              <Route path="/warehouse" element={<Warehouse />} />
              <Route path={LEGAL_PATHS.privacy} element={<PrivacyPolicy />} />
              <Route path={LEGAL_PATHS.terms} element={<CustomerTerms />} />
              <Route path={LEGAL_PATHS.sellerTerms} element={<SellerTerms />} />
              <Route path={LEGAL_PATHS.shipping} element={<ShippingPolicy />} />
              <Route path={LEGAL_PATHS.returns} element={<ReturnRefundPolicy />} />
              <Route path={LEGAL_PATHS.about} element={<AboutUs />} />
              <Route path={LEGAL_PATHS.contact} element={<ContactUs />} />
              <Route path={LEGAL_PATHS.faq} element={<Faq />} />

              {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
          <CompareDrawer />
        </StaffOnlyGate>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
