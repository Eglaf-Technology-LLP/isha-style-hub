import { useEffect, useState } from "react";
import { Home as HomeIcon, KeyRound } from "lucide-react";
import { SignInSecurityDialog } from "@/components/auth/SignInSecurity";
import { userContact } from "@/lib/authIdentifier";
import { RAZORPAYX_PAYOUTS_ENABLED } from "@/lib/payoutRail";
import { STAFF_ONLY_MODE } from "@/lib/staffMode";
import {
  DISPUTES_TAB_ENABLED,
  PAYOUT_RATES_CARD_ENABLED,
  RETURN_SETTINGS_ENABLED,
  SHIPPING_CHARGE_CARD_ENABLED,
} from "@/lib/hiddenFeatures";
import { useShown } from "@/hooks/useSuperAdmin";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { NewOrdersBanner } from "@/components/NewOrdersBanner";
import { Badge } from "@/components/ui/badge";
import { 
  Package, 
  FolderOpen, 
  LayoutDashboard, 
  LogOut, 
  Loader2,
  Eye,
  ShoppingCart,
  Sparkles,
  Wallet,
  BarChart3,
  AlertTriangle,
  RotateCcw,
  Store,
  ShieldAlert,
  Landmark,
  Ban,
  HandCoins,
  UserCheck,
  TrendingUp,
  Layers,
  ShieldCheck,
  Star,
  Warehouse as WarehouseIcon,
  FileCheck2,
  GalleryHorizontalEnd,
  Banknote,
  Receipt,
  Percent,
} from "lucide-react";
import { HeroSlidesManagement } from "@/components/admin/HeroSlidesManagement";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { useAdmin } from "@/hooks/useAdmin";
import { useWarehouseAccess } from "@/hooks/useWarehouseAccess";
import { useVendor } from "@/hooks/useVendor";
import { useCategories } from "@/hooks/useCategories";
import { useOrders } from "@/hooks/useOrders";
import { useProductCounts } from "@/hooks/useProducts";
import { useDiscounts } from "@/hooks/useDiscounts";
import { useFlashSales } from "@/hooks/useFlashSales";
import { useMoneySummary } from "@/hooks/useMoneySummary";
import { useLowStockAlerts } from "@/hooks/useLowStockAlerts";
import { useReturnRequests } from "@/hooks/useReturnRequests";
import { ProductManagement } from "@/components/admin/ProductManagement";
import { PromotionsManagement } from "@/components/admin/PromotionsManagement";
import { PaymentManagement } from "@/components/admin/PaymentManagement";
import { OrderManagement } from "@/components/admin/OrderManagement";
import { CategoryManagement } from "@/components/admin/CategoryManagement";
import { HsnManagement } from "@/components/admin/HsnManagement";
import { CustomerShippingCard } from "@/components/admin/CustomerShippingCard";
import { PlatformRatesCard } from "@/components/admin/PlatformRatesCard";
import { FeeInvoicesCard } from "@/components/FeeInvoicesCard";
import { CodTrackingCard } from "@/components/CodTrackingCard";
import { StatementDownload } from "@/components/StatementDownload";
import { SalesAnalyticsDashboard } from "@/components/admin/SalesAnalyticsDashboard";
import { InventoryAlerts } from "@/components/admin/InventoryAlerts";
import { ReturnManagement } from "@/components/admin/ReturnManagement";
import { VendorManagement } from "@/components/admin/VendorManagement";
import { ProductModeration } from "@/components/admin/ProductModeration";
import { VendorCatalogManagement } from "@/components/admin/VendorCatalogManagement";
import { VendorPerformanceAnalytics } from "@/components/admin/VendorPerformanceAnalytics";
import { DisputeManagement } from "@/components/admin/DisputeManagement";
import { SettlementLedger } from "@/components/admin/SettlementLedger";
import { CancelledOrdersManagement } from "@/components/admin/CancelledOrdersManagement";
import { VendorPayoutManagement } from "@/components/admin/VendorPayoutManagement";
import { ReviewModeration } from "@/components/admin/ReviewModeration";
import { RazorpayXPanel } from "@/components/admin/RazorpayXPanel";
import { ReturnSettingsCard } from "@/components/admin/ReturnSettingsCard";
import { EwayBillsManagement } from "@/components/admin/EwayBillsManagement";
import { useUrlTab } from "@/hooks/useDeepLink";
import { supabase } from "@/integrations/supabase/client";
import { NotificationBell } from "@/components/NotificationBell";
import { InlineSignInForm } from "@/components/auth/InlineSignInForm";
import { AccessCheckFailed } from "@/components/auth/AccessCheckFailed";
import logo from "@/assets/logo.png";
import { formatMoney } from "@/lib/format";

export default function Admin() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [urlTab, setTab] = useUrlTab("dashboard");
  // Hidden screens (src/lib/hiddenFeatures.ts): a super admin sees them all.
  const showDisputes = useShown(DISPUTES_TAB_ENABLED);
  const showPayoutRates = useShown(PAYOUT_RATES_CARD_ENABLED);
  const showReturnSettings = useShown(RETURN_SETTINGS_ENABLED);
  const showShippingCharge = useShown(SHIPPING_CHARGE_CARD_ENABLED);
  // A link to a hidden tab (src/lib/hiddenFeatures.ts) opens the dashboard.
  const tab = urlTab === "disputes" && !showDisputes ? "dashboard" : urlTab;
  const [vendorsTab, setVendorsTab] = useUrlTab("applications", "sub");
  // Payouts > sub-tab; a link to a hidden or unknown one opens Boutique payouts.
  const [urlPayoutsTab, setPayoutsTab] = useUrlTab("payouts", "sub");
  const payoutsTabs = ["payouts", "cod", "invoices", ...(showPayoutRates ? ["rates"] : [])];
  const payoutsTab = payoutsTabs.includes(urlPayoutsTab) ? urlPayoutsTab : "payouts";
  const { user, signOut, loading: authLoading } = useAuth();
  const { isAdmin, loading: adminLoading, failed: adminCheckFailed, retry: retryAdminCheck } = useAdmin();
  const { canOperate: canOperateWarehouse } = useWarehouseAccess();
  const { vendor } = useVendor();
  const redirectParam = searchParams.get("redirect");
  const [securityOpen, setSecurityOpen] = useState(false);

  // /admin is the only sign-in surface in the app, used by regular
  // customers too (e.g. Checkout's sign-in gate links here with
  // ?redirect=/checkout). Once signed in, send them back where they came
  // from instead of falling through to the admin-only "Access Denied"
  // screen below.
  useEffect(() => {
    if (!user) return;
    const redirect = searchParams.get("redirect");
    if (redirect) navigate(redirect, { replace: true });
  }, [user, searchParams, navigate]);
  const { categories, loading: categoriesLoading } = useCategories();
  const { orders, loading: ordersLoading } = useOrders(isAdmin);
  // Two counts, not the whole catalogue (see useProducts.ts).
  const { data: productCounts, isPending: productsLoading } = useProductCounts();
  const { discounts } = useDiscounts();
  const { activeFlashSales } = useFlashSales(isAdmin);
  // Same figures as Admin > Payments (admin_money_summary), so the two agree.
  const { figures: money, raw: moneyRaw, loading: moneyLoading } = useMoneySummary(isAdmin);
  const { totalAlerts: lowStockAlerts } = useLowStockAlerts();
  const { returnRequests } = useReturnRequests(isAdmin);

  const pendingOrdersCount = orders.filter((o) => o.order_status === "pending").length;
  const pendingReturnsCount = returnRequests.filter((r) => r.status === "pending").length;
  const pendingModerationCount = productCounts?.pendingReview ?? 0;
  // Parcels that can't be booked until their e-way bill number is entered.
  const [pendingEwayBillsCount, setPendingEwayBillsCount] = useState(0);
  useEffect(() => {
    if (!isAdmin) return;
    supabase
      .from("eway_bills")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending")
      .then(({ count }) => setPendingEwayBillsCount(count ?? 0));
  }, [isAdmin, tab]);

  const handleSignOut = async () => {
    await signOut();
    toast.success('Signed out successfully');
    navigate('/');
  };


  // Loading state
  if (authLoading || adminLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  // Not logged in - show login form
  if (!user) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <Card className="w-full max-w-md">
          <CardHeader className="text-center">
            <CardTitle className="text-2xl font-serif">
              {redirectParam ? 'Sign In' : 'Admin Login'}
            </CardTitle>
            <CardDescription>
              {redirectParam ? 'AllBoutiqs' : 'AllBoutiqs Dashboard'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <InlineSignInForm variant="staff" />
          </CardContent>
        </Card>
      </div>
    );
  }

  // The admin check couldn't be made: not a "denied" (src/lib/accessCheck.ts).
  if (adminCheckFailed) return <AccessCheckFailed onRetry={() => retryAdminCheck()} />;

  // Logged in but not admin
  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <Card className="w-full max-w-md">
          <CardHeader className="text-center">
            <CardTitle className="text-2xl font-serif text-destructive">Access Denied</CardTitle>
            <CardDescription>
              You don't have admin privileges. Please contact the administrator to get access.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground text-center">
              Logged in as: {userContact(user)}
            </p>
            {vendor && vendor.status === 'approved' && (
              <Button className="w-full" onClick={() => navigate('/vendor')}>
                Go to Vendor Dashboard
              </Button>
            )}
            {canOperateWarehouse && (
              <Button className="w-full" onClick={() => navigate('/warehouse')}>
                Go to Warehouse
              </Button>
            )}
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" onClick={() => navigate('/')}>
                Go to Store
              </Button>
              <Button variant="destructive" className="flex-1" onClick={handleSignOut}>
                Sign Out
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Admin Header */}
      <header className="sticky top-0 z-50 bg-card border-b border-border">
        <div className="container mx-auto px-4">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-4">
              {/* An admin's home is the admin dashboard. */}
              <Link to="/admin" aria-label="AllBoutiqs - admin home">
                <img src={logo} alt="AllBoutiqs" className="h-12 lg:h-14 w-auto object-contain" />
              </Link>
              <Badge variant="secondary">Admin</Badge>
              <Button variant="ghost" size="sm" asChild>
                <Link to="/admin" className="gap-1.5">
                  <HomeIcon className="h-4 w-4" /> Home
                </Link>
              </Button>
            </div>
            <div className="flex items-center gap-4">
              <span className="text-sm text-muted-foreground hidden md:inline">
                {userContact(user)}
              </span>
              <NotificationBell />
              <Link to="/warehouse">
                <Button variant="ghost" size="sm">
                  <WarehouseIcon className="h-4 w-4 mr-2" />
                  Warehouse
                </Button>
              </Link>
              {/* Hidden while staff only see their own area. */}
              {!STAFF_ONLY_MODE && (
                <Link to="/">
                  <Button variant="ghost" size="sm">
                    <Eye className="h-4 w-4 mr-2" />
                    View Store
                  </Button>
                </Link>
              )}
              <Button variant="ghost" size="sm" onClick={() => setSecurityOpen(true)} title="Password & sign-in">
                <KeyRound className="h-4 w-4 lg:mr-2" />
                <span className="hidden lg:inline">Password</span>
              </Button>
              <Button variant="ghost" size="sm" onClick={handleSignOut}>
                <LogOut className="h-4 w-4 mr-2" />
                Logout
              </Button>
            </div>
          </div>
        </div>
        <SignInSecurityDialog open={securityOpen} onOpenChange={setSecurityOpen} />
      </header>

      <div className="container mx-auto px-4 py-8">
        <Tabs value={tab} onValueChange={setTab} className="space-y-6">
          <TabsList className="flex flex-wrap h-auto w-full max-w-5xl justify-start">
            <TabsTrigger value="dashboard" className="flex items-center gap-1">
              <LayoutDashboard className="h-4 w-4" />
              <span className="hidden sm:inline">Dashboard</span>
            </TabsTrigger>
            <TabsTrigger value="analytics" className="flex items-center gap-1">
              <BarChart3 className="h-4 w-4" />
              <span className="hidden sm:inline">Analytics</span>
            </TabsTrigger>
            <TabsTrigger value="inventory" className="flex items-center gap-1 relative">
              <AlertTriangle className="h-4 w-4" />
              <span className="hidden sm:inline">Inventory</span>
              {lowStockAlerts > 0 && (
                <Badge variant="destructive" className="absolute -top-2 -right-2 h-5 w-5 p-0 text-xs flex items-center justify-center">
                  {lowStockAlerts}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="products" className="flex items-center gap-1">
              <Package className="h-4 w-4" />
              <span className="hidden sm:inline">Products</span>
            </TabsTrigger>
            <TabsTrigger value="categories" className="flex items-center gap-1">
              <FolderOpen className="h-4 w-4" />
              <span className="hidden sm:inline">Categories</span>
            </TabsTrigger>
            <TabsTrigger value="home-banner" className="flex items-center gap-1">
              <GalleryHorizontalEnd className="h-4 w-4" />
              <span className="hidden sm:inline">Home Banner</span>
            </TabsTrigger>
            <TabsTrigger value="orders" className="flex items-center gap-1 relative">
              <ShoppingCart className="h-4 w-4" />
              <span className="hidden sm:inline">Orders</span>
              {pendingOrdersCount > 0 && (
                <Badge variant="destructive" className="absolute -top-2 -right-2 h-5 w-5 p-0 text-xs flex items-center justify-center">
                  {pendingOrdersCount}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="returns" className="flex items-center gap-1 relative">
              <RotateCcw className="h-4 w-4" />
              <span className="hidden sm:inline">Returns</span>
              {pendingReturnsCount > 0 && (
                <Badge variant="destructive" className="absolute -top-2 -right-2 h-5 w-5 p-0 text-xs flex items-center justify-center">
                  {pendingReturnsCount}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="cancelled" className="flex items-center gap-1">
              <Ban className="h-4 w-4" />
              <span className="hidden sm:inline">Cancelled</span>
            </TabsTrigger>
            <TabsTrigger value="eway-bills" className="flex items-center gap-1 relative">
              <FileCheck2 className="h-4 w-4" />
              <span className="hidden sm:inline">E-way bills</span>
              {pendingEwayBillsCount > 0 && (
                <Badge variant="destructive" className="absolute -top-2 -right-2 h-5 w-5 p-0 text-xs flex items-center justify-center">
                  {pendingEwayBillsCount}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="promotions" className="flex items-center gap-1">
              <Sparkles className="h-4 w-4" />
              <span className="hidden sm:inline">Promotions</span>
            </TabsTrigger>
            <TabsTrigger value="payments" className="flex items-center gap-1">
              <Wallet className="h-4 w-4" />
              <span className="hidden sm:inline">Payments</span>
            </TabsTrigger>
            {showDisputes && (
              <TabsTrigger value="disputes" className="flex items-center gap-1">
                <ShieldAlert className="h-4 w-4" />
                <span className="hidden sm:inline">Disputes</span>
              </TabsTrigger>
            )}
            <TabsTrigger value="settlements" className="flex items-center gap-1">
              <Landmark className="h-4 w-4" />
              <span className="hidden sm:inline">Settlements</span>
            </TabsTrigger>
            <TabsTrigger value="vendor-payouts" className="flex items-center gap-1">
              <HandCoins className="h-4 w-4" />
              <span className="hidden sm:inline">Payouts</span>
            </TabsTrigger>
            <TabsTrigger value="vendors" className="flex items-center gap-1">
              <Store className="h-4 w-4" />
              <span className="hidden sm:inline">Vendors</span>
            </TabsTrigger>
            <TabsTrigger value="reviews" className="flex items-center gap-1">
              <Star className="h-4 w-4" />
              <span className="hidden sm:inline">Reviews</span>
            </TabsTrigger>
          </TabsList>

          {/* Dashboard Tab */}
          <TabsContent value="dashboard" className="space-y-6">
            <NewOrdersBanner />
            <div className="grid md:grid-cols-4 gap-6">
              <Card>
                <CardHeader>
                  <CardTitle className="text-lg">Total Products</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-4xl font-bold text-primary">
                    {productsLoading ? '...' : (productCounts?.total ?? 0)}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle className="text-lg">Categories</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-4xl font-bold text-primary">
                    {categoriesLoading ? '...' : categories.length}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle className="text-lg">Total Orders</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-4xl font-bold text-primary">
                    {ordersLoading ? '...' : orders.length}
                  </p>
                  {moneyRaw && (
                    <p className="text-xs text-muted-foreground mt-1">
                      {moneyRaw.orders.active_n} active · {moneyRaw.orders.cancelled_n} cancelled
                    </p>
                  )}
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle className="text-lg">Net sales</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-4xl font-bold text-primary">
                    {moneyLoading || !money ? '...' : formatMoney(money.netSales)}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Cancelled orders and returns not counted. Details in Payments.
                  </p>
                </CardContent>
              </Card>
            </div>

            <div className="grid md:grid-cols-3 gap-6 mt-6">
              <Card>
                <CardHeader>
                  <CardTitle>Pending Orders</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-3xl font-bold">
                    {ordersLoading ? '...' : orders.filter(o => o.order_status === 'pending').length}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle>Active Discounts</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-3xl font-bold">
                    {discounts.filter(d => d.is_active).length}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle>Active Flash Sales</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-3xl font-bold">
                    {activeFlashSales.length}
                  </p>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* Analytics Tab */}
          <TabsContent value="analytics">
            <SalesAnalyticsDashboard />
          </TabsContent>

          {/* Inventory Tab */}
          <TabsContent value="inventory">
            <InventoryAlerts />
          </TabsContent>

          {/* Products Tab */}
          <TabsContent value="products">
            <ProductManagement categories={categories} />
          </TabsContent>

          {/* Categories Tab */}
          <TabsContent value="categories" className="space-y-6">
            <CategoryManagement />
            <HsnManagement />
          </TabsContent>

          {/* Home page hero carousel */}
          <TabsContent value="home-banner">
            <HeroSlidesManagement />
          </TabsContent>

          {/* Orders Tab */}
          <TabsContent value="orders">
            <OrderManagement isAdmin={isAdmin} />
          </TabsContent>

          {/* Returns Tab */}
          <TabsContent value="returns" className="space-y-6">
            {showReturnSettings && <ReturnSettingsCard />}
            <ReturnManagement />
          </TabsContent>

          {/* Cancelled Orders Tab */}
          <TabsContent value="cancelled">
            <CancelledOrdersManagement isAdmin={isAdmin} />
          </TabsContent>

          {/* E-way bills: parcels over the limit wait here for their number */}
          <TabsContent value="eway-bills">
            <EwayBillsManagement />
          </TabsContent>

          {/* Promotions Tab */}
          <TabsContent value="promotions" className="space-y-6">
            {showShippingCharge && <CustomerShippingCard />}
            <PromotionsManagement />
          </TabsContent>

          {/* Payments Tab */}
          <TabsContent value="payments">
            <PaymentManagement isAdmin={isAdmin} />
          </TabsContent>

          {showDisputes && (
            <TabsContent value="disputes">
              <DisputeManagement isAdmin={isAdmin} />
            </TabsContent>
          )}

          <TabsContent value="settlements">
            <SettlementLedger isAdmin={isAdmin} />
          </TabsContent>

          {/* Payouts - one sub-tab per job instead of every card stacked on
              one long page. The statement covers all of them, so it sits
              beside the sub-tabs. */}
          <TabsContent value="vendor-payouts">
            <Tabs value={payoutsTab} onValueChange={setPayoutsTab} className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <TabsList className="flex flex-wrap h-auto justify-start">
                  <TabsTrigger value="payouts" className="flex items-center gap-1">
                    <HandCoins className="h-4 w-4" />
                    Boutique payouts
                  </TabsTrigger>
                  <TabsTrigger value="cod" className="flex items-center gap-1">
                    <Banknote className="h-4 w-4" />
                    Cash on Delivery
                  </TabsTrigger>
                  <TabsTrigger value="invoices" className="flex items-center gap-1">
                    <Receipt className="h-4 w-4" />
                    Fee invoices
                  </TabsTrigger>
                  {showPayoutRates && (
                    <TabsTrigger value="rates" className="flex items-center gap-1">
                      <Percent className="h-4 w-4" />
                      Fees &amp; rates
                    </TabsTrigger>
                  )}
                </TabsList>
                <StatementDownload admin />
              </div>

              <TabsContent value="payouts" className="space-y-6">
                {/* RazorpayX payouts paused until the account number is in. */}
                {RAZORPAYX_PAYOUTS_ENABLED && <RazorpayXPanel />}
                <VendorPayoutManagement isAdmin={isAdmin} />
              </TabsContent>
              <TabsContent value="cod">
                <CodTrackingCard admin />
              </TabsContent>
              <TabsContent value="invoices">
                <FeeInvoicesCard admin />
              </TabsContent>
              {showPayoutRates && (
                <TabsContent value="rates">
                  <PlatformRatesCard />
                </TabsContent>
              )}
            </Tabs>
          </TabsContent>

          {/* Vendors Tab - four genuinely different jobs (approve new
              vendors, watch how existing ones are doing, manage a specific
              vendor's catalogue on their behalf, moderate pending product
              listings) used to be stacked one after another on a single
              page - everything visible at once, nothing easy to find on
              its own. Split into its own nested tab strip instead, mirroring
              the same pattern the top-level admin nav already uses. */}
          <TabsContent value="reviews">
            <ReviewModeration />
          </TabsContent>

          <TabsContent value="vendors">
            <Tabs value={vendorsTab} onValueChange={setVendorsTab} className="space-y-6">
              <TabsList className="flex flex-wrap h-auto w-full max-w-3xl justify-start">
                <TabsTrigger value="applications" className="flex items-center gap-1">
                  <UserCheck className="h-4 w-4" />
                  Applications &amp; Stores
                </TabsTrigger>
                <TabsTrigger value="performance" className="flex items-center gap-1">
                  <TrendingUp className="h-4 w-4" />
                  Performance
                </TabsTrigger>
                <TabsTrigger value="catalog" className="flex items-center gap-1">
                  <Layers className="h-4 w-4" />
                  Manage Catalogue
                </TabsTrigger>
                <TabsTrigger value="moderation" className="flex items-center gap-1 relative">
                  <ShieldCheck className="h-4 w-4" />
                  Product Moderation
                  {pendingModerationCount > 0 && (
                    <Badge variant="destructive" className="absolute -top-2 -right-2 h-5 w-5 p-0 text-xs flex items-center justify-center">
                      {pendingModerationCount}
                    </Badge>
                  )}
                </TabsTrigger>
              </TabsList>

              <TabsContent value="applications">
                <VendorManagement />
              </TabsContent>
              <TabsContent value="performance">
                <VendorPerformanceAnalytics />
              </TabsContent>
              <TabsContent value="catalog">
                <VendorCatalogManagement />
              </TabsContent>
              <TabsContent value="moderation">
                <ProductModeration />
              </TabsContent>
            </Tabs>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
