import { useEffect, useState } from "react";
import { itemOptionsLabel } from "@/lib/itemOptions";
import { RAZORPAYX_PAYOUTS_ENABLED } from "@/lib/payoutRail";
import { CustomisationDetails } from "@/components/CustomisationDetails";
import { MadeToOrderBadge } from "@/components/MadeToOrderNote";
import type { CustomisationChoice } from "@/lib/customisation";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { AccessCheckFailed } from "@/components/auth/AccessCheckFailed";
import { useQueryClient } from "@tanstack/react-query";
import { liveProductCountKey } from "@/hooks/useLiveProductCount";
import { useVendor } from "@/hooks/useVendor";
import { useCategories } from "@/hooks/useCategories";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { usePagination } from "@/hooks/usePagination";
import { PaginationBar } from "@/components/PaginationBar";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Loader2,
  Check,
  Package,
  ShoppingCart,
  IndianRupee,
  Store,
  Eye,
  Plus,
  Pencil,
  Trash2,
  Landmark,
  LayoutDashboard,
  BarChart3,
  AlertTriangle,
  RotateCcw,
} from "lucide-react";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { VENDOR_PRODUCT_COLUMNS } from "@/lib/vendorProduct";
import { VendorSettingsDialog } from "@/components/vendor/VendorSettingsDialog";
import { InventoryAlerts } from "@/components/admin/InventoryAlerts";
import { VariantStockDialog } from "@/components/admin/VariantStockDialog";
import { VendorAnalyticsSection } from "@/components/vendor/VendorAnalyticsSection";
import { VendorEarningsBreakdown } from "@/components/vendor/VendorEarningsBreakdown";
import { InvoiceDownloadButton } from "@/components/InvoiceDownloadButton";
import { CreditNoteButton } from "@/components/CreditNoteButton";
import { mayHaveCreditNote } from "@/lib/invoiceLine";
import { useLowStockAlerts } from "@/hooks/useLowStockAlerts";
import { useShipments } from "@/hooks/useShipments";
import { useListSeenTracking } from "@/hooks/useListSeenTracking";
import { NewOrdersBanner } from "@/components/NewOrdersBanner";
import { ShipmentTimelineDialog } from "@/components/admin/ShipmentTimelineDialog";
import { ShipNowDialog } from "@/components/admin/ShipNowDialog";
import { EwayBillPdfLink, EwayBillStatusLine } from "@/components/vendor/EwayBillStatusLine";
import { useEwayBills } from "@/hooks/useEwayBills";
import { formatShortDate, vendorOrderStatusColors, vendorOrderStatusLabel } from "@/lib/warehouse";
import { VendorOrderDetailsDialog } from "@/components/admin/VendorOrderDetailsDialog";
import { ProductVariant, ProductSpecification, mapDbVariant } from "@/hooks/useProducts";
import { productMatchesQuery } from "@/lib/productSearch";
import { RefundSummaryCell } from "@/components/RefundSummaryCell";
import { VendorCancelOrderDialog } from "@/components/vendor/VendorCancelOrderDialog";
import { isPartCancellableByCustomer } from "@/lib/orderCancel";
import { ProductImportExportDialog } from "@/components/admin/ProductImportExportDialog";
import { ReturnManagement } from "@/components/admin/ReturnManagement";
import { Banknote, ExternalLink, FileBarChart, History, ImageOff, Receipt, Ruler, Wallet, XCircle } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { useProductSelection, type ProductBulkPatch } from "@/lib/productBulk";
import { ProductBulkBar } from "@/components/product-editor/ProductBulkBar";
import { VendorReports } from "@/components/vendor/VendorReports";
import { VendorSizeCharts } from "@/components/vendor/VendorSizeCharts";
import { VerifiedBoutiqueBadge } from "@/components/VerifiedBoutiqueBadge";
import { FoundingBoutiqueBadge } from "@/components/FoundingBoutiqueBadge";
import type { AiContentStatus } from "@/lib/aiContent";
import { VendorPayoutStages } from "@/components/vendor/VendorPayoutStages";
import { PayoutAccountStatusBadge } from "@/components/vendor/PayoutAccountStatusBadge";
import { formatPayoutDate } from "@/lib/payoutDates";
import { invokeEdgeFunction } from "@/lib/invokeEdgeFunction";
import { BankVerificationStatus, type BankCheck } from "@/components/vendor/BankVerificationStatus";
import { useFlashFocus, useFocusParam, useFocusTarget, useUrlTab } from "@/hooks/useDeepLink";
import { changedIdentity, findTakenIdentity, firstOnPage, takenMessage } from "@/lib/vendorIdentity";
import { usePlatformRates } from "@/hooks/usePlatformRates";
import { useFoundingPeriod } from "@/hooks/useFoundingPeriod";
import { nextDay, zeroCommissionPeriods, zeroCommissionUntil } from "@/lib/founding";
import { FeeInvoicesCard } from "@/components/FeeInvoicesCard";
import { CodTrackingCard } from "@/components/CodTrackingCard";
import { StatementDownload } from "@/components/StatementDownload";
import { formatDate } from "@/lib/dates";
import { businessTypeLabel } from "@/lib/vendorKyc";
import { CUSTOMISATION_ENABLED } from "@/lib/customisation";
import { formatMoney, orderIdQuery, orderRef } from "@/lib/format";
import { notYetPaidOut } from "@/lib/vendorMoney";
import { useGoodsSplitter } from "@/lib/orderAmounts";
import { GoodsSplitRows } from "@/components/GoodsSplitRows";
import { boutiqueDiscountShare } from "@/lib/coupons";
import { VENDOR_PAYOUT_SAVE_BUTTON_ENABLED } from "@/lib/hiddenFeatures";
import { useShown } from "@/hooks/useSuperAdmin";
import { RecordDateCells, RecordDateHeads } from "@/components/RecordDates";

interface VendorProduct {
  id: string;
  created_at?: string | null;
  updated_at?: string | null;
  name: string;
  // Customer price (MRP incl. GST); product_value = what the boutique entered.
  price: number;
  product_value?: number | null;
  compare_at_value?: number | null;
  stock_quantity: number;
  low_stock_threshold: number;
  is_active: boolean;
  approval_status: string;
  // Why the marketplace team rejected it, shown in the list.
  rejection_reason?: string | null;
  images: string[];
  description: string | null;
  category_id: string | null;
  compare_at_price: number | null;
  sku: string | null;
  variants: ProductVariant[];
  weight_grams: number | null;
  length_cm: number | null;
  breadth_cm: number | null;
  height_cm: number | null;
  specifications: ProductSpecification[];
  country_of_origin: string;
  net_quantity: string;
  is_returnable: boolean;
  cod_available: boolean;
  prep_days: number | null;
  made_to_order: boolean;
  customisable?: boolean;
  ai_content_status: AiContentStatus | null;
  ai_original_photo_paths: string[];
  video_url: string | null;
  video_is_primary: boolean;
  video_status: string | null;
}

interface VendorOrder {
  id: string;
  order_id: string;
  subtotal: number;
  shipping_cost: number;
  commission_amount: number;
  net_payable: number;
  // Set when delivered: the earliest day this can be paid out (return
  // window / Razorpay settlement); payout_id once a payout run includes it.
  delivered_at: string | null;
  payout_eligible_on: string | null;
  payout_id: string | null;
  rzp_transfer_status: string | null;
  rzp_transfer_amount: number | null;
  rzp_transfer_error: string | null;
  rzp_released_at: string | null;
  rzp_settled_at: string | null;
  rzp_settlement_utr: string | null;
  // COD: when this part's cash reached AllBoutiqs from Shiprocket.
  cod_received_at?: string | null;
  // Cancelled / returned after it left the boutique: the courier &
  // logistics charge stays, taken off the next payout.
  logistics_kept?: boolean;
  status: string;
  tracking_number: string | null;
  carrier: string | null;
  created_at: string;
  updated_at: string;
  customer_name?: string;
  shipping_address?: {
    address_line1?: string;
    address_line2?: string | null;
    city?: string;
    state?: string;
    pincode?: string;
    country?: string;
  } | null;
  payment_status?: string;
  payment_method?: string;
  discount_code?: string | null;
  // This boutique's share of the order's coupon (not the whole order's).
  discount_amount?: number;
  items?: VendorOrderItem[];
  // Warehouse route: the parcel goes to the AllBoutiqs warehouse, which
  // checks it and sends it on to the customer.
  via_warehouse?: boolean;
  ready_by: string | null;
  qc_status: string | null;
  qc_notes: string | null;
  arrived_at_warehouse_at: string | null;
}

interface VendorOrderItem {
  product_id: string;
  // Customisation charge per piece (already in price).
  customisation_price: number | null;
  product_title: string;
  variant_title: string | null;
  size: string | null;
  color: string | null;
  sku: string | null;
  quantity: number;
  price: number;
  discount_amount: number | null;
  // What the customer asked for, if they customised it (make it from this).
  customisation: CustomisationChoice | null;
  // Made after the order (no stock taken); sold_out_terms when it's a
  // sold-out size made to order.
  made_to_order?: boolean;
  sold_out_terms?: unknown;
}

// The product list's quick filters, each with its count. "Live on site":
// listed and approved - what customers can see.
type ProductStatusFilter = "all" | "live" | "hidden" | "pending" | "rejected" | "low_stock" | "out_of_stock";
// The same rule as the Inventory tab (useLowStockAlerts): each size against
// the product's low-stock alert (1 by default). Made to Order listings have
// no stock to run out of.
const stockAlert = (p: VendorProduct): "out" | "low" | null => {
  if (p.made_to_order) return null;
  if (p.stock_quantity <= 0) return "out";
  const pieces = p.variants.length > 0 ? p.variants.map((v) => v.stock) : [p.stock_quantity];
  return pieces.some((n) => n > 0 && n <= (p.low_stock_threshold ?? 1)) ? "low" : null;
};
const PRODUCT_STATUS_FILTERS: { key: ProductStatusFilter; label: string; test: (p: VendorProduct) => boolean }[] = [
  { key: "all", label: "All", test: () => true },
  { key: "live", label: "Live on site", test: (p) => p.is_active && p.approval_status === "approved" },
  { key: "hidden", label: "Hidden", test: (p) => !p.is_active },
  { key: "pending", label: "Waiting for review", test: (p) => p.approval_status === "pending_review" },
  { key: "rejected", label: "Rejected", test: (p) => p.approval_status === "rejected" },
  { key: "low_stock", label: "Low stock", test: (p) => stockAlert(p) === "low" },
  { key: "out_of_stock", label: "Out of stock", test: (p) => stockAlert(p) === "out" },
];
const APPROVAL_LABELS: Record<string, string> = {
  approved: "Approved",
  pending_review: "Waiting for review",
  rejected: "Rejected",
};

// Payouts tab's sub-tabs (?sub=).
const PAYOUT_SUB_TABS = ["overview", "history", "cod", "invoices", "account"];

interface PayoutAccountForm {
  account_holder_name: string;
  bank_account_number: string;
  bank_ifsc: string;
  bank_name: string;
  business_type: string;
  pan: string;
  legal_business_name: string;
}

type PayoutErrorKey = keyof PayoutAccountForm | "bank_account_confirm";

const BUSINESS_TYPES = ["individual", "proprietorship", "partnership", "private_limited", "llp", "huf"];

export default function VendorDashboard() {
  const { vendor, loading, failed: vendorFailed, signedOut, refresh: refreshVendor } = useVendor();
  // Waits for the boutique, rather than first fetching every boutique's products.
  const { totalAlerts: lowStockAlerts } = useLowStockAlerts(vendor?.id, { enabled: !!vendor });
  const { categories } = useCategories();
  const navigate = useNavigate();
  const [tab, setTab] = useUrlTab("dashboard");
  const platformRates = usePlatformRates();
  const { period: foundingPeriod } = useFoundingPeriod();
  const [hasPayoutAccount, setHasPayoutAccount] = useState(false);
  const showPayoutSave = useShown(VENDOR_PAYOUT_SAVE_BUTTON_ENABLED);
  const [products, setProducts] = useState<VendorProduct[]>([]);
  const [orders, setOrders] = useState<VendorOrder[]>([]);
  const [acceptingOrderId, setAcceptingOrderId] = useState<string | null>(null);
  const [cancellingOrder, setCancellingOrder] = useState<VendorOrder | null>(null);
  const [productSearch, setProductSearch] = useState("");
  const [productCategoryFilter, setProductCategoryFilter] = useState<string>("all");
  const [productStatusFilter, setProductStatusFilter] = useState<ProductStatusFilter>("all");
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const [orderStatusTab, setOrderStatusTab] = useState<
    "all" | "pending" | "confirmed" | "processing" | "warehouse" | "shipped" | "delivered" | "cancelled" | "returned_ndr"
  >("all");
  const { lastSeenAt: orderListLastSeenAt, markSeen: markOrderListSeen } = useListSeenTracking("orders_vendor");
  const [orderSearch, setOrderSearch] = useState("");
  const [orderPaymentFilter, setOrderPaymentFilter] = useState<"all" | "paid" | "pending" | "failed" | "refunded">(
    "all",
  );
  const [dataLoading, setDataLoading] = useState(true);
  const [payoutAccount, setPayoutAccount] = useState<PayoutAccountForm>({
    account_holder_name: "",
    bank_account_number: "",
    bank_ifsc: "",
    bank_name: "",
    business_type: "individual",
    pan: "",
    legal_business_name: "",
  });
  const [bankCheck, setBankCheck] = useState<BankCheck | null>(null);
  const [payoutSaving, setPayoutSaving] = useState(false);
  // Account number / PAN as saved, and each field's problem under it -
  // including "already used by another boutique" (src/lib/vendorIdentity.ts).
  const [savedPayoutIdentity, setSavedPayoutIdentity] = useState({ bank_account_number: "", pan: "" });
  const [payoutErrors, setPayoutErrors] = useState<Partial<Record<PayoutErrorKey, string>>>({});
  // A new or changed account number is typed twice (client corrections,
  // 15 Nov 2026, 1.2.3); the saved one isn't asked for again.
  const [payoutAccountConfirm, setPayoutAccountConfirm] = useState("");
  const payoutAccountChanged =
    !!payoutAccount.bank_account_number.trim() &&
    payoutAccount.bank_account_number.trim() !== savedPayoutIdentity.bank_account_number.trim();
  const setPayoutField = (k: keyof PayoutAccountForm, v: string) => {
    setPayoutAccount((f) => ({ ...f, [k]: v }));
    setPayoutErrors((e) => {
      const clear: PayoutErrorKey[] = k === "bank_account_number" ? [k, "bank_account_confirm"] : [k];
      return clear.some((c) => e[c]) ? { ...e, ...Object.fromEntries(clear.map((c) => [c, undefined])) } : e;
    });
  };
  const payoutError = (k: PayoutErrorKey) =>
    payoutErrors[k] ? <p className="text-xs text-destructive">{payoutErrors[k]}</p> : null;
  const [settingsOpen, setSettingsOpen] = useState(false);

  const savePayoutAccount = async () => {
    if (!vendor) return;
    const problems: Partial<Record<PayoutErrorKey, string>> = {};
    if (!payoutAccount.account_holder_name.trim()) problems.account_holder_name = "Enter the account holder name";
    if (!payoutAccount.bank_account_number.trim()) problems.bank_account_number = "Enter the account number";
    else if (payoutAccountChanged) {
      const confirm = payoutAccountConfirm.trim();
      if (!confirm) problems.bank_account_confirm = "Enter the account number again";
      else if (confirm !== payoutAccount.bank_account_number.trim()) problems.bank_account_confirm = "Account numbers don't match";
    }
    if (!payoutAccount.bank_ifsc.trim()) problems.bank_ifsc = "Enter the IFSC code";
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(payoutAccount.pan.trim().toUpperCase())) {
      problems.pan = "Enter a valid PAN (e.g. ABCDE1234F) - Razorpay needs it to pay you";
    }

    // A changed account number another boutique already has - checked
    // together with the rest, so every problem shows at once. (A PAN may be
    // shared between boutiques.)
    setPayoutSaving(true);
    const { taken, error: checkError } = await findTakenIdentity(
      changedIdentity(
        {
          ...(problems.bank_account_number ? {} : { bank_account: payoutAccount.bank_account_number }),
        },
        { bank_account: savedPayoutIdentity.bank_account_number },
      ),
      vendor.id,
    );
    if (taken.includes("bank_account")) problems.bank_account_number = takenMessage("bank_account");
    setPayoutErrors(problems);
    const ids: Partial<Record<PayoutErrorKey, string>> = {
      account_holder_name: "po-name",
      bank_account_number: "po-acc",
      bank_account_confirm: "po-acc-confirm",
      bank_ifsc: "po-ifsc",
      pan: "po-pan",
    };
    const keys = Object.keys(problems) as PayoutErrorKey[];
    if (checkError || keys.length) {
      setPayoutSaving(false);
      if (checkError) toast.error(`Couldn't check your details: ${checkError}`);
      else {
        toast.error(keys.length === 1 ? "Please fix the highlighted field" : `Please fix ${keys.length} highlighted fields`);
        firstOnPage(keys.map((k) => ids[k]!))?.focus();
      }
      return;
    }
    try {
      const { error } = await supabase.from("vendor_payout_accounts").upsert(
        {
          vendor_id: vendor.id,
          account_holder_name: payoutAccount.account_holder_name.trim(),
          bank_account_number: payoutAccount.bank_account_number.trim(),
          bank_ifsc: payoutAccount.bank_ifsc.trim().toUpperCase(),
          bank_name: payoutAccount.bank_name.trim() || null,
          business_type: payoutAccount.business_type,
          pan: payoutAccount.pan.trim().toUpperCase(),
          legal_business_name: payoutAccount.legal_business_name.trim() || null,
        },
        { onConflict: "vendor_id" }
      );
      if (error) throw error;
      setHasPayoutAccount(true);
      setSavedPayoutIdentity({ bank_account_number: payoutAccount.bank_account_number.trim(), pan: payoutAccount.pan.trim().toUpperCase() });
      setPayoutAccountConfirm("");

      // Register the bank account for payouts (RazorpayX) and start the ₹1
      // check - paused while RazorpayX payouts are off.
      if (!RAZORPAYX_PAYOUTS_ENABLED) {
        await refreshVendor();
        toast.success("Payout details saved");
        return;
      }
      const { data: reg, errorMessage } = await invokeEdgeFunction<{ status: string; error: string | null }>(
        "razorpayx-payouts",
        { action: "register", vendor_id: vendor.id },
      );
      await refreshVendor();
      setBankCheck({ status: reg?.status ?? "not_started", error: reg?.error ?? errorMessage ?? null });
      if (errorMessage) {
        toast.error(`Saved, but we couldn't register the account for payouts yet: ${errorMessage}`);
      } else if (reg?.status === "verified") {
        toast.success("Payout details saved - bank account verified");
      } else {
        toast.success("Payout details saved - we'll check the bank account before your first payout");
      }
    } catch (e: any) {
      toast.error(e.message || "Failed to save payout details");
    } finally {
      setPayoutSaving(false);
    }
  };

  // The commission line on the "Expected earnings" card: 0% only for a Founding
  // Boutique, in the founding period or its own one; else its override or
  // the platform rate - the rule effective_commission_pct() applies. Other
  // boutiques see "Commission 10% · technology & service fee 2%" (client
  // corrections Part 2, A18.1).
  const commissionLine = () => {
    if (!vendor) return "";
    const today = platformRates.today;
    const rateOn = (day: string) =>
      vendor.commission_rate ?? platformRates.versions.find((v) => v.effective_from <= day)?.marketplace_commission_pct;
    const pct = (n: number | null | undefined) => (n == null ? "—" : `${Number(n)}%`);
    const techFeeOn = (day: string) => platformRates.versions.find((v) => v.effective_from <= day)?.technology_fee_pct;
    // The 0% is commission only: the technology & service fee is still
    // charged in the founding period (client corrections, 15 Nov 2026).
    const techFeeNote = (day: string) => {
      const fee = techFeeOn(day);
      return fee == null ? "" : ` (${pct(fee)} technology & service fee still applies)`;
    };
    const periods = zeroCommissionPeriods(foundingPeriod, vendor);
    const zeroUntil = zeroCommissionUntil(periods, today);
    if (zeroUntil) {
      return `Commission 0% until ${formatDate(zeroUntil)} (founding period)${techFeeNote(today)}, then ${pct(rateOn(nextDay(zeroUntil)))}`;
    }
    const now = `Commission ${pct(rateOn(today))}`;
    const next = periods.filter((p) => p.from > today).sort((a, b) => a.from.localeCompare(b.from))[0];
    if (next) {
      return `${now} · 0% on orders from ${formatDate(next.from)} to ${formatDate(zeroCommissionUntil(periods, next.from) ?? next.until)}${techFeeNote(next.from)}, then ${pct(rateOn(nextDay(zeroCommissionUntil(periods, next.from) ?? next.until)))}`;
    }
    const fee = techFeeOn(today);
    return fee == null ? now : `${now} · technology & service fee ${pct(fee)}`;
  };

  const deleteProduct = async (p: VendorProduct) => {
    if (!window.confirm(`Delete “${p.name}”? This cannot be undone.`)) return;
    try {
      const { error } = await supabase.from("products").delete().eq("id", p.id);
      if (error) throw error;
      setProducts((prev) => prev.filter((x) => x.id !== p.id));
      toast.success("Product deleted");
    } catch (e: any) {
      toast.error(e.message || "Failed to delete product");
    }
  };

  // No boutique yet / not approved: sent on below, while rendering.
  useEffect(() => {
    if (loading || vendor?.status !== "approved") return;
    fetchAll();
  }, [loading, vendor]);

  // "Live products (N)" in the header links here with ?status=live: switch
  // the product list to that filter, then drop the param so the button works
  // again the next time it is tapped.
  const statusParam = searchParams.get("status");
  useEffect(() => {
    if (!statusParam) return;
    if (PRODUCT_STATUS_FILTERS.some((f) => f.key === statusParam)) {
      setProductStatusFilter(statusParam as ProductStatusFilter);
      setProductSearch("");
      setProductCategoryFilter("all");
    }
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        params.delete("status");
        return params;
      },
      { replace: true },
    );
  }, [statusParam, setSearchParams]);

  // Any change to the product list (added, edited, hidden, shown, deleted)
  // refreshes the header's live count straight away.
  useEffect(() => {
    if (vendor?.id) queryClient.invalidateQueries({ queryKey: liveProductCountKey(vendor.id) });
  }, [products, vendor?.id, queryClient]);

  const fetchAll = async () => {
    if (!vendor) return;
    setDataLoading(true);
    try {
      const [prodRes, voRes, payoutRes] = await Promise.all([
        supabase
          .from("products")
          .select(VENDOR_PRODUCT_COLUMNS)
          .eq("vendor_id", vendor.id)
          .order("created_at", { ascending: false }),
        supabase
          .from("vendor_orders")
          .select(
            "id, order_id, subtotal, shipping_cost, commission_amount, net_payable, status, tracking_number, carrier, created_at, updated_at, delivered_at, payout_eligible_on, payout_id, rzp_transfer_status, rzp_transfer_amount, rzp_transfer_error, rzp_released_at, rzp_settled_at, rzp_settlement_utr, cod_received_at, logistics_kept, ready_by, qc_status, qc_notes, arrived_at_warehouse_at"
          )
          .eq("vendor_id", vendor.id)
          .order("created_at", { ascending: false }),
        supabase
          .from("vendor_payout_accounts")
          .select("account_holder_name, bank_account_number, bank_ifsc, bank_name, business_type, pan, legal_business_name, rzpx_status, rzpx_error")
          .eq("vendor_id", vendor.id)
          .maybeSingle(),
      ]);

      if (prodRes.error) throw prodRes.error;
      setProducts(
        (prodRes.data || []).map((p: any) => ({
          ...p,
          variants: (p.product_variants || []).map(mapDbVariant),
        }))
      );

      if (payoutRes.data) {
        const pa = payoutRes.data as any;
        setPayoutAccount({
          account_holder_name: pa.account_holder_name ?? "",
          bank_account_number: pa.bank_account_number ?? "",
          bank_ifsc: pa.bank_ifsc ?? "",
          bank_name: pa.bank_name ?? "",
          business_type: pa.business_type ?? "individual",
          pan: pa.pan ?? "",
          legal_business_name: pa.legal_business_name ?? "",
        });
        setSavedPayoutIdentity({ bank_account_number: pa.bank_account_number ?? "", pan: pa.pan ?? "" });
        setBankCheck({ status: pa.rzpx_status, error: pa.rzpx_error });
      }
      setHasPayoutAccount(!!payoutRes.data);

      const vOrders = (voRes.data || []) as VendorOrder[];
      // fetch customer names for these orders
      if (vOrders.length > 0) {
        const ids = vOrders.map((o) => o.order_id);
        const { data: ords } = await supabase
          .from("orders")
          .select(
            // No customer phone or email for boutiques (Part 7, 4.2) - AllBoutiqs
            // stays the only contact; they appear only on the tax invoice.
            "id, customer_name, shipping_address, payment_status, payment_method, subtotal, discount_code, discount_amount, fulfilment_route"
          )
          .in("id", ids);
        const map = new Map((ords || []).map((o: any) => [o.id, o]));
        vOrders.forEach((o) => {
          const ord = map.get(o.order_id);
          o.customer_name = ord?.customer_name || "Customer";
          o.shipping_address = ord?.shipping_address;
          o.payment_status = ord?.payment_status;
          o.payment_method = ord?.payment_method;
          o.discount_code = ord?.discount_code ?? null;
          o.discount_amount = ord?.discount_amount ?? 0;
          o.via_warehouse = ord?.fulfilment_route === "warehouse";
        });

        // Scoped to this vendor's own vendor_order_id - a multi-vendor order's
        // other sellers' items must never show up here. This was the actual
        // gap behind "vendor always confuse what they have to deliver": the
        // table showed commission/payout numbers but never the products
        // themselves, so there was nothing to pack against.
        const vendorOrderIds = vOrders.map((o) => o.id);
        const { data: itemRows } = await supabase
          .from("order_items")
          .select("vendor_order_id, product_id, product_title, variant_title, size, color, sku, quantity, price, discount_amount, customisation_price, customisation, made_to_order, sold_out_terms")
          .in("vendor_order_id", vendorOrderIds);
        const itemsByVendorOrder = new Map<string, VendorOrderItem[]>();
        (itemRows || []).forEach((item: any) => {
          const list = itemsByVendorOrder.get(item.vendor_order_id) ?? [];
          list.push(item);
          itemsByVendorOrder.set(item.vendor_order_id, list);
        });
        vOrders.forEach((o) => {
          o.items = itemsByVendorOrder.get(o.id) ?? [];
          // Only the coupon share on this boutique's own items.
          o.discount_amount = boutiqueDiscountShare(o.items, o.discount_amount, map.get(o.order_id)?.subtotal);
        });
      }
      setOrders(vOrders);
    } catch (e: any) {
      console.error("dashboard load error:", e);
      toast.error("Failed to load dashboard data");
    } finally {
      setDataLoading(false);
    }
  };

  const toggleActive = async (p: VendorProduct, value: boolean) => {
    try {
      const { error } = await supabase
        .from("products")
        .update({ is_active: value })
        .eq("id", p.id);
      if (error) throw error;
      setProducts((prev) =>
        prev.map((x) => (x.id === p.id ? { ...x, is_active: value } : x))
      );
      toast.success(value ? "Product listed" : "Product unlisted");
    } catch (e: any) {
      toast.error(e.message || "Failed to update product");
    }
  };

  const acceptVendorOrder = async (order: VendorOrder) => {
    if (!vendor || order.status !== "pending") return;
    setAcceptingOrderId(order.id);
    try {
      const { data, error } = await supabase
        .from("vendor_orders")
        .update({ status: "confirmed" })
        .eq("id", order.id)
        .eq("vendor_id", vendor.id)
        .eq("status", "pending")
        .select("id")
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("This order has already changed. Refresh the page and check its status.");
      setOrders((previous) => previous.map((item) => item.id === order.id ? { ...item, status: "confirmed" } : item));
      toast.success("Order confirmed. The customer and AllBoutiqs have been told.");
    } catch (error) {
      // A database refusal arrives as a plain { message } object, not an Error.
      const message = (error as { message?: string } | null)?.message;
      toast.error(message ? `Couldn't confirm this order: ${message}` : "Couldn't confirm this order");
    } finally {
      setAcceptingOrderId(null);
    }
  };

  const { forwardShipmentFor, actioningId, checkServiceability, shipNow, cancelShipment } = useShipments(
    orders.map((o) => o.id)
  );
  const { requiredValue: ewayBillValue, openForwardBill, billForShipment, refetch: refetchEwayBills } = useEwayBills(
    orders.map((o) => o.id)
  );
  // Ship Now may only ask for an e-way bill - show where it stands right away.
  const shipNowAndTrack: typeof shipNow = async (...args) => {
    const outcome = await shipNow(...args);
    if (outcome.status !== "failed") refetchEwayBills();
    return outcome;
  };

  const statusColors: Record<string, string> = {
    pending: "bg-yellow-100 text-yellow-800",
    confirmed: "bg-blue-100 text-blue-800",
    processing: "bg-purple-100 text-purple-800",
    shipped: "bg-indigo-100 text-indigo-800",
    out_for_delivery: "bg-indigo-100 text-indigo-800",
    delivered: "bg-green-100 text-green-800",
    cancelled: "bg-red-100 text-red-800",
    returned: "bg-gray-100 text-gray-800",
    ndr: "bg-orange-100 text-orange-800",
  };

  // A vendor with a real volume of orders can't scan one flat table to find
  // what needs action right now - these tabs split orders into the buckets
  // that actually drive what a vendor does next (confirm it, ship it, it's
  // done, it's dead), each with a live count, so "which orders still need
  // confirming" is a click instead of a scroll-and-squint.
  const ORDER_STATUS_TABS: { key: typeof orderStatusTab; label: string; statuses: string[] | null }[] = [
    { key: "all", label: "All Orders", statuses: null },
    { key: "pending", label: "Need to Confirm", statuses: ["pending"] },
    { key: "confirmed", label: "Confirmed", statuses: ["confirmed"] },
    { key: "processing", label: "Processing", statuses: ["processing"] },
    // Warehouse route: on its way to, or checked in at, the AllBoutiqs warehouse.
    { key: "warehouse", label: "At Warehouse", statuses: ["in_transit_to_warehouse", "at_warehouse", "qc_failed"] },
    { key: "shipped", label: "Shipped", statuses: ["shipped", "out_for_delivery"] },
    { key: "delivered", label: "Delivered", statuses: ["delivered"] },
    { key: "cancelled", label: "Cancelled", statuses: ["cancelled"] },
    { key: "returned_ndr", label: "Returned / NDR", statuses: ["returned", "ndr"] },
  ];
  // "All Orders" stays an honest live total. Every other tab's number is
  // "how many changed into this bucket since I last opened this tab" -
  // opening it (below) marks it seen, so it only comes back once
  // something genuinely new lands there.
  const orderStatusCounts = Object.fromEntries(
    ORDER_STATUS_TABS.map((t) => {
      if (!t.statuses) return [t.key, orders.length];
      const seenAt = orderListLastSeenAt(t.key);
      const count = orders.filter(
        (o) => t.statuses!.includes(o.status) && (!seenAt || new Date(o.updated_at) > new Date(seenAt)),
      ).length;
      return [t.key, count];
    }),
  ) as Record<typeof orderStatusTab, number>;

  // Computed (and paginated) before the loading/approval early-return below,
  // not after it - usePagination calls hooks internally, which must never
  // run only on some renders. This exact ordering mistake shipped once
  // already in ProductManagement.tsx and threw a real "Rendered more hooks
  // than during the previous render" error the moment `loading` (or here,
  // vendor approval) flipped between renders.
  const visibleProducts = products.filter((p) => {
    if (productCategoryFilter !== "all" && p.category_id !== productCategoryFilter) return false;
    if (!PRODUCT_STATUS_FILTERS.find((f) => f.key === productStatusFilter)!.test(p)) return false;
    if (productSearch.trim() && !productMatchesQuery(p, productSearch)) return false;
    return true;
  });
  const {
    page: productPage,
    setPage: setProductPage,
    totalPages: productTotalPages,
    paginatedItems: paginatedProducts,
    totalItems: totalVisibleProducts,
    pageSize: productPageSize,
  } = usePagination(visibleProducts, 25);
  // Ticked rows for the bulk actions - everything the filters show, on any page.
  const productSelection = useProductSelection(visibleProducts.map((p) => p.id));
  const applyBulkUpdate = (ids: string[], patch: ProductBulkPatch) => {
    const changed = new Set(ids);
    setProducts((prev) => prev.map((p) => (changed.has(p.id) ? { ...p, ...patch } : p)));
  };
  const applyBulkDelete = (ids: string[]) => {
    const gone = new Set(ids);
    setProducts((prev) => prev.filter((p) => !gone.has(p.id)));
  };
  const categoryName = (id: string | null) => (id ? categories.find((c) => c.id === id)?.name ?? null : null);
  const visibleOrders = orders.filter((o) => {
    const tabDef = ORDER_STATUS_TABS.find((t) => t.key === orderStatusTab);
    if (tabDef?.statuses && !tabDef.statuses.includes(o.status)) return false;
    if (orderPaymentFilter !== "all" && (o.payment_status || "pending") !== orderPaymentFilter) return false;
    if (orderSearch.trim()) {
      const q = orderSearch.trim().toLowerCase();
      const matchesOrderId = o.order_id.toLowerCase().includes(orderIdQuery(orderSearch));
      const matchesCustomer = (o.customer_name || "").toLowerCase().includes(q);
      const matchesItems = (o.items || []).some(
        (item) => item.product_title.toLowerCase().includes(q) || (item.sku || "").toLowerCase().includes(q),
      );
      if (!matchesOrderId && !matchesCustomer && !matchesItems) return false;
    }
    return true;
  });
  const {
    page: orderPage,
    setPage: setOrderPage,
    totalPages: orderTotalPages,
    paginatedItems: paginatedOrders,
    totalItems: totalOrders,
    pageSize: orderPageSize,
  } = usePagination(visibleOrders, 10);
  // Product value / customisation / GST of each order on this page.
  const splitGoods = useGoodsSplitter(paginatedOrders.flatMap((o) => (o.items ?? []).map((i) => i.product_id)));

  // A notification about an order opens its status tab and page and
  // highlights the row, where the actions (confirm, ship) are.
  useFocusTarget({
    items: orders,
    ready: !dataLoading && tab === "orders",
    getId: (o) => o.id,
    matches: (o, id) => o.id === id || o.order_id === id,
    reveal: (o) => {
      const statusTab = ORDER_STATUS_TABS.find((t) => t.statuses?.includes(o.status))?.key ?? "all";
      setOrderSearch("");
      setOrderPaymentFilter("all");
      setOrderStatusTab(statusTab);
      if (statusTab !== "all") markOrderListSeen(statusTab);
    },
    visibleItems: visibleOrders,
    pageSize: orderPageSize,
    setPage: setOrderPage,
    onMissing: () => toast.error("That order is no longer in your orders list."),
  });
  // Payouts > sub-tab. A payout notification links to ?tab=payouts&focus=
  // with an order or "account" and no &sub=, so open the sub-tab that shows it:
  // an order already in a bank transfer is in Payout history, any other in
  // Overview (waiting / in queue).
  const [urlPayoutSub, setPayoutSub] = useUrlTab("", "sub");
  const { focusId } = useFocusParam();
  const focusedPayoutSub = (() => {
    if (tab !== "payouts" || !focusId) return null;
    if (focusId === "account") return "account";
    const o = orders.find((x) => x.id === focusId);
    if (!o) return null;
    return o.payout_id || o.rzp_transfer_status === "released" ? "history" : "overview";
  })();
  const payoutSub = PAYOUT_SUB_TABS.includes(urlPayoutSub)
    ? urlPayoutSub
    : (focusedPayoutSub ?? "overview");
  useFlashFocus(!dataLoading && tab === "payouts");

  // Only a spinner while the boutique loads: the header can't tell a seller
  // yet, and showed the shop's own header and footer (a "different page").
  // Also on signing out, until the Home page opens (useVendor's signedOut).
  if (loading || signedOut) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }
  // The lookup couldn't be made: not "no boutique" (src/lib/accessCheck.ts).
  if (vendorFailed) return <AccessCheckFailed onRetry={refreshVendor} />;
  if (!vendor) return <Navigate to="/sell-with-us" replace />;
  if (vendor.status !== "approved") return <Navigate to="/vendor/pending" replace />;

  // Expected earnings: every order that counts for payouts (Cash on Delivery
  // too) and isn't in a payout yet, after commission, fees and taxes - less
  // the charges on orders cancelled / returned after dispatch. The same
  // total Payouts > Overview shows as "Not yet sent to your bank".
  const revenue = notYetPaidOut(orders);
  const pendingOrders = orders.filter((o) => o.status === "pending").length;

  return (
    <div className="min-h-screen bg-background">
      <Header />

      {/* Vendor header */}
      <div className="border-b border-border bg-secondary/30">
        <div className="container mx-auto px-4 py-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-12 w-12 rounded-lg bg-primary/10 flex items-center justify-center">
              <Store className="h-6 w-6 text-primary" />
            </div>
            <div>
              <h1 className="text-2xl font-serif font-bold">{vendor.name}</h1>
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <span>/store/{vendor.slug}</span>
                <Badge variant="outline" className="font-mono text-xs">
                  {vendor.boutique_code}
                </Badge>
                {vendor.is_verified && <VerifiedBoutiqueBadge size="sm" />}
                {vendor.is_founding && <FoundingBoutiqueBadge size="sm" />}
                {vendor.is_trusted && (
                  <Badge variant="secondary" className="text-xs">
                    Trusted Partner
                  </Badge>
                )}
              </div>
            </div>
          </div>
          <div className="flex gap-2">
            {/* "View my store" is in the header, on every Seller Dashboard page. */}
            <Button variant="ghost" size="sm" onClick={() => setSettingsOpen(true)}>
              Store settings
            </Button>
          </div>
        </div>
      </div>

      <div className="container mx-auto px-4 py-8">
        <Tabs value={tab} onValueChange={setTab} className="space-y-6">
          <TabsList className="grid w-full max-w-6xl grid-cols-9">
            <TabsTrigger value="dashboard" aria-label="Dashboard" className="flex items-center gap-1">
              <LayoutDashboard className="h-4 w-4" />
              <span className="hidden sm:inline">Dashboard</span>
            </TabsTrigger>
            <TabsTrigger value="analytics" aria-label="Analytics" className="flex items-center gap-1">
              <BarChart3 className="h-4 w-4" />
              <span className="hidden sm:inline">Analytics</span>
            </TabsTrigger>
            <TabsTrigger value="inventory" aria-label="Inventory" className="flex items-center gap-1 relative">
              <AlertTriangle className="h-4 w-4" />
              <span className="hidden sm:inline">Inventory</span>
              {lowStockAlerts > 0 && (
                <Badge variant="destructive" className="absolute -top-2 -right-2 h-5 w-5 p-0 text-xs flex items-center justify-center">
                  {lowStockAlerts}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="products" aria-label="Products" className="flex items-center gap-1">
              <Package className="h-4 w-4" />
              <span className="hidden sm:inline">Products</span>
            </TabsTrigger>
            <TabsTrigger value="size-charts" aria-label="Size charts" className="flex items-center gap-1">
              <Ruler className="h-4 w-4" />
              <span className="hidden sm:inline">Size charts</span>
            </TabsTrigger>
            <TabsTrigger value="orders" aria-label="Orders" className="flex items-center gap-1">
              <ShoppingCart className="h-4 w-4" />
              <span className="hidden sm:inline">Orders</span>
            </TabsTrigger>
            <TabsTrigger value="returns" aria-label="Returns" className="flex items-center gap-1">
              <RotateCcw className="h-4 w-4" />
              <span className="hidden sm:inline">Returns</span>
            </TabsTrigger>
            <TabsTrigger value="payouts" aria-label="Payouts" className="flex items-center gap-1">
              <Landmark className="h-4 w-4" />
              <span className="hidden sm:inline">Payouts</span>
            </TabsTrigger>
            <TabsTrigger value="reports" aria-label="Reports" className="flex items-center gap-1">
              <FileBarChart className="h-4 w-4" />
              <span className="hidden sm:inline">Reports</span>
            </TabsTrigger>
          </TabsList>

          {/* Dashboard Tab */}
          <TabsContent value="dashboard" className="space-y-6">
            <NewOrdersBanner />
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm text-muted-foreground flex items-center gap-2">
                    <Package className="h-4 w-4" /> Products
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-3xl font-bold">
                    {dataLoading ? "..." : products.length}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm text-muted-foreground flex items-center gap-2">
                    <ShoppingCart className="h-4 w-4" /> Orders
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-3xl font-bold">
                    {dataLoading ? "..." : orders.length}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm text-muted-foreground flex items-center gap-2">
                    <ShoppingCart className="h-4 w-4" /> Pending fulfilment
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-3xl font-bold">
                    {dataLoading ? "..." : pendingOrders}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm text-muted-foreground flex items-center gap-2">
                    <IndianRupee className="h-4 w-4" /> Expected earnings (orders in progress)
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-3xl font-bold">
                    {dataLoading ? "..." : formatMoney(revenue)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Not yet sent to your bank, after commission, fees and taxes
                  </p>
                  <p className="text-xs text-muted-foreground">{commissionLine()}</p>
                  <Link to="/vendor?tab=payouts" className="mt-1 inline-block text-xs text-primary hover:underline">
                    See Payouts
                  </Link>
                </CardContent>
              </Card>
            </div>
            <VendorEarningsBreakdown vendorId={vendor.id} />
          </TabsContent>

          {/* Analytics Tab */}
          <TabsContent value="analytics">
            <VendorAnalyticsSection vendorId={vendor.id} />
          </TabsContent>

          {/* Inventory Tab */}
          <TabsContent value="inventory">
            <InventoryAlerts vendorId={vendor.id} />
          </TabsContent>

          {/* Products Tab */}
          <TabsContent value="products">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-4 space-y-0">
                <CardTitle className="flex items-center gap-2">
                  <Package className="h-5 w-5" /> Your products
                </CardTitle>
                <div className="flex items-center gap-2">
                  <ProductImportExportDialog
                    products={products}
                    categories={categories}
                    vendorId={vendor.id}
                    isVendorTrusted={vendor.is_trusted}
                    onImported={fetchAll}
                  />
                  {/* Its own page, not a pop-up (pages/VendorProductEditor.tsx). */}
                  <Button size="sm" asChild>
                    <Link to="/vendor/products/new">
                      <Plus className="h-4 w-4 mr-2" /> Add product
                    </Link>
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                {!dataLoading && products.length > 0 && (
                  <>
                    {/* Every product's state at a glance - and one click to see just those. */}
                    <div className="mb-3 flex flex-wrap gap-2">
                      {PRODUCT_STATUS_FILTERS.map((f) => {
                        const count = products.filter(f.test).length;
                        const active = productStatusFilter === f.key;
                        return (
                          <button
                            key={f.key}
                            type="button"
                            onClick={() => setProductStatusFilter(active && f.key !== "all" ? "all" : f.key)}
                            aria-pressed={active}
                            className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                              active
                                ? "border-primary bg-primary text-primary-foreground"
                                : count === 0
                                  ? "border-border text-muted-foreground/60"
                                  : f.key === "rejected" || f.key === "out_of_stock"
                                    ? "border-destructive/40 text-destructive hover:bg-destructive/5"
                                    : "border-border hover:border-foreground/40"
                            }`}
                          >
                            {f.label} <span className="font-semibold">{count}</span>
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 mb-4">
                      <Input
                        placeholder="Search by name, SKU or variant..."
                        value={productSearch}
                        onChange={(e) => setProductSearch(e.target.value)}
                        className="max-w-xs"
                      />
                      <Select value={productCategoryFilter} onValueChange={setProductCategoryFilter}>
                        <SelectTrigger className="w-40">
                          <SelectValue placeholder="Category" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All categories</SelectItem>
                          {categories.map((c) => (
                            <SelectItem key={c.id} value={c.id}>
                              {c.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {(productSearch || productCategoryFilter !== "all" || productStatusFilter !== "all") && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setProductSearch("");
                            setProductCategoryFilter("all");
                            setProductStatusFilter("all");
                          }}
                        >
                          Clear filters
                        </Button>
                      )}
                    </div>
                  </>
                )}
                {dataLoading ? (
                  <div className="flex justify-center py-8">
                    <Loader2 className="h-6 w-6 animate-spin text-primary" />
                  </div>
                ) : products.length === 0 ? (
                  <p className="text-center text-muted-foreground py-8">
                    No products yet. Use “Add product” to create your first listing.
                  </p>
                ) : visibleProducts.length === 0 ? (
                  <p className="text-center text-muted-foreground py-8">
                    No products match these filters.
                  </p>
                ) : (
                  <>
                    <ProductBulkBar
                      totalCount={visibleProducts.length}
                      selection={productSelection}
                      wording="listing"
                      onUpdated={applyBulkUpdate}
                      onDeleted={applyBulkDelete}
                    />
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="w-10" />
                            <TableHead className="w-12">#</TableHead>
                            <TableHead>Product</TableHead>
                            <TableHead>Product Value (excl. GST)</TableHead>
                            <TableHead>Stock</TableHead>
                            <TableHead>Approval</TableHead>
                            <TableHead>Visible</TableHead>
                            <RecordDateHeads />
                            <TableHead className="text-right">Actions</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {paginatedProducts.map((p, idx) => {
                            const category = categoryName(p.category_id);
                            const live = p.is_active && p.approval_status === "approved";
                            return (
                              <TableRow key={p.id} data-state={productSelection.isSelected(p.id) ? "selected" : undefined}>
                                <TableCell>
                                  <Checkbox
                                    checked={productSelection.isSelected(p.id)}
                                    onCheckedChange={(v) => productSelection.toggle(p.id, v === true)}
                                    aria-label={`Select ${p.name}`}
                                  />
                                </TableCell>
                                <TableCell className="text-sm text-muted-foreground">
                                  {(productPage - 1) * productPageSize + idx + 1}
                                </TableCell>
                                <TableCell>
                                  <div className="flex min-w-[260px] items-center gap-3">
                                    <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted">
                                      {p.images?.[0] ? (
                                        <img src={p.images[0]} alt="" className="h-full w-full object-cover" loading="lazy" />
                                      ) : (
                                        <ImageOff className="h-4 w-4 text-muted-foreground" />
                                      )}
                                    </div>
                                    <div className="min-w-0">
                                      <div className="font-medium">{p.name}</div>
                                      <div className="text-xs text-muted-foreground">
                                        {[
                                          p.sku ? `SKU ${p.sku}` : null,
                                          category,
                                          p.variants.length > 0 ? `${p.variants.length} variant${p.variants.length === 1 ? "" : "s"}` : null,
                                        ]
                                          .filter(Boolean)
                                          .join(" · ")}
                                      </div>
                                      <div className="mt-1 flex flex-wrap gap-1">
                                        {/* The product's type at a glance (Part 8, 48). */}
                                        <Badge variant="outline" className="text-[10px] font-normal">
                                          {p.made_to_order ? "Made after order" : "Ready to Ship"}
                                        </Badge>
                                        {!p.cod_available && (
                                          <Badge variant="outline" className="text-[10px] font-normal" title="Cash on Delivery is off for this product">
                                            No COD
                                          </Badge>
                                        )}
                                        {CUSTOMISATION_ENABLED && p.customisable && (
                                          <Badge variant="outline" className="text-[10px] font-normal">
                                            Custom Fit
                                          </Badge>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                </TableCell>
                                <TableCell>
                                  {formatMoney(Number(p.product_value ?? p.price))}
                                  <div className="text-xs text-muted-foreground">MRP {formatMoney(Number(p.price))}</div>
                                </TableCell>
                                <TableCell>
                                  {/* Made to Order has no stock: it is made after the order. */}
                                  {p.made_to_order ? (
                                    <span className="text-xs text-muted-foreground">No stock needed</span>
                                  ) : (
                                    <div className="flex items-center gap-2">
                                      <span className={stockAlert(p) === "out" ? "font-medium text-destructive" : undefined}>{p.stock_quantity}</span>
                                      <VariantStockDialog productName={p.name} variants={p.variants} />
                                    </div>
                                  )}
                                  {stockAlert(p) === "out" ? (
                                    <div className="text-xs text-destructive">Out of stock</div>
                                  ) : stockAlert(p) === "low" ? (
                                    <div className="text-xs text-amber-700">Low stock</div>
                                  ) : null}
                                </TableCell>
                                <TableCell className="max-w-[220px]">
                                  <Badge
                                    variant={
                                      p.approval_status === "approved"
                                        ? "secondary"
                                        : p.approval_status === "rejected"
                                        ? "destructive"
                                        : "outline"
                                    }
                                  >
                                    {APPROVAL_LABELS[p.approval_status] ?? p.approval_status.replace(/_/g, " ")}
                                  </Badge>
                                  {p.approval_status === "rejected" && p.rejection_reason && (
                                    <div className="mt-1 text-xs text-destructive">{p.rejection_reason}</div>
                                  )}
                                </TableCell>
                                <TableCell>
                                  <Select
                                    value={p.is_active ? "listed" : "unlisted"}
                                    onValueChange={(v) => toggleActive(p, v === "listed")}
                                  >
                                    <SelectTrigger className="w-28 h-8 text-xs">
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectItem value="listed">Listed</SelectItem>
                                      <SelectItem value="unlisted">Hidden</SelectItem>
                                    </SelectContent>
                                  </Select>
                                  <div className={`mt-1 text-xs ${live ? "text-emerald-700" : "text-muted-foreground"}`}>
                                    {live ? "Live on site" : p.is_active ? "Not live until approved" : "Not on site"}
                                  </div>
                                </TableCell>
                                <RecordDateCells created={p.created_at} updated={p.updated_at} />
                                <TableCell className="text-right whitespace-nowrap">
                                  {live && (
                                    <Button variant="ghost" size="icon" aria-label={`See ${p.name} on the site`} asChild>
                                      <Link to={`/product/${p.id}`} target="_blank" rel="noopener noreferrer">
                                        <Eye className="h-4 w-4" />
                                      </Link>
                                    </Button>
                                  )}
                                  <Button variant="ghost" size="icon" aria-label={`Edit ${p.name}`} asChild>
                                    <Link to={`/vendor/products/${p.id}`}>
                                      <Pencil className="h-4 w-4" />
                                    </Link>
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    aria-label={`Delete ${p.name}`}
                                    onClick={() => deleteProduct(p)}
                                  >
                                    <Trash2 className="h-4 w-4 text-destructive" />
                                  </Button>
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>
                  </>
                )}
                <PaginationBar
                  page={productPage}
                  totalPages={productTotalPages}
                  onPageChange={setProductPage}
                  totalItems={totalVisibleProducts}
                  pageSize={productPageSize}
                />
              </CardContent>
            </Card>
          </TabsContent>

          {/* Orders Tab */}
          <TabsContent value="size-charts">
            <VendorSizeCharts vendorId={vendor.id} />
          </TabsContent>

          <TabsContent value="orders">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <ShoppingCart className="h-5 w-5" /> Orders to fulfil
                </CardTitle>
              </CardHeader>
              <CardContent>
                {dataLoading ? (
                  <div className="flex justify-center py-8">
                    <Loader2 className="h-6 w-6 animate-spin text-primary" />
                  </div>
                ) : orders.length === 0 ? (
                  <p className="text-center text-muted-foreground py-8">
                    No orders yet. Orders will appear here once customers buy your products.
                  </p>
                ) : (
                  <>
                    <Tabs
                      value={orderStatusTab}
                      onValueChange={(v) => {
                        setOrderStatusTab(v as typeof orderStatusTab);
                        if (v !== "all") markOrderListSeen(v);
                      }}
                      className="mb-4"
                    >
                      <TabsList className="flex flex-wrap h-auto w-full justify-start gap-1">
                        {ORDER_STATUS_TABS.map((t) => (
                          <TabsTrigger key={t.key} value={t.key} className="gap-1.5">
                            {t.label}
                            <Badge variant="secondary" className="h-5 min-w-5 px-1 text-xs">
                              {orderStatusCounts[t.key]}
                            </Badge>
                          </TabsTrigger>
                        ))}
                      </TabsList>
                    </Tabs>

                    <div className="flex flex-wrap items-center gap-2 mb-4">
                      <Input
                        placeholder="Search by order ID, customer, product or SKU..."
                        value={orderSearch}
                        onChange={(e) => setOrderSearch(e.target.value)}
                        className="max-w-sm"
                      />
                      <Select
                        value={orderPaymentFilter}
                        onValueChange={(v) => setOrderPaymentFilter(v as typeof orderPaymentFilter)}
                      >
                        <SelectTrigger className="w-40">
                          <SelectValue placeholder="Payment status" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All Payments</SelectItem>
                          <SelectItem value="paid">Paid</SelectItem>
                          <SelectItem value="pending">Payment Pending</SelectItem>
                          <SelectItem value="failed">Failed</SelectItem>
                          <SelectItem value="refunded">Refunded</SelectItem>
                        </SelectContent>
                      </Select>
                      {(orderSearch || orderPaymentFilter !== "all" || orderStatusTab !== "all") && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setOrderSearch("");
                            setOrderPaymentFilter("all");
                            setOrderStatusTab("all");
                          }}
                        >
                          Clear filters
                        </Button>
                      )}
                    </div>
                  </>
                )}
                {dataLoading ? null : orders.length === 0 ? null : visibleOrders.length === 0 ? (
                  <p className="text-center text-muted-foreground py-8">
                    No orders match these filters. Try a different search term or status.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-12">#</TableHead>
                          <TableHead>Order</TableHead>
                          <TableHead>Items to Deliver</TableHead>
                          <TableHead>Order Value</TableHead>
                          <TableHead>Customer</TableHead>
                          <TableHead>Commission</TableHead>
                          <TableHead>Net Payable</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead>Shipment</TableHead>
                          <TableHead></TableHead>
                          <TableHead>Refunds</TableHead>
                          <TableHead>Invoice</TableHead>
                          <RecordDateHeads />
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {paginatedOrders.map((o, idx) => (
                          <TableRow key={o.id} data-focus-id={o.id}>
                            <TableCell className="text-sm text-muted-foreground">
                              {(orderPage - 1) * orderPageSize + idx + 1}
                            </TableCell>
                            <TableCell className="whitespace-nowrap font-mono text-xs">
                              {orderRef(o.order_id)}
                              <div className="text-muted-foreground">
                                {formatDate(o.created_at)}
                              </div>
                              <div className="mt-1">
                                <VendorOrderDetailsDialog
                                  data={{
                                    orderId: o.order_id,
                                    vendorOrderId: o.id,
                                    createdAt: o.created_at,
                                    vendorName: vendor?.name || "Your store",
                                    status: o.status,
                                    paymentMethod: o.payment_method || "",
                                    paymentStatus: o.payment_status || "pending",
                                    customerName: o.customer_name || "Customer",
                                    shippingAddress: o.shipping_address,
                                    items: o.items || [],
                                    subtotal: o.subtotal,
                                    shippingCost: o.shipping_cost,
                                    discountCode: o.discount_code,
                                    discountAmount: o.discount_amount,
                                    shipment: forwardShipmentFor(o.id) ?? null,
                                  }}
                                  showCustomerContact={false}
                                  forBoutique
                                />
                              </div>
                            </TableCell>
                            <TableCell>
                              {o.items && o.items.length > 0 ? (
                                <div className="space-y-1.5">
                                  {o.items.map((item, i) => (
                                    <div key={i} className="text-xs">
                                      <span className="font-medium">{item.product_title}</span>
                                      <span className="text-muted-foreground"> × {item.quantity}</span>
                                      {itemOptionsLabel(item) && (
                                        <div className="text-muted-foreground">{itemOptionsLabel(item)}</div>
                                      )}
                                      {/* The one thing that actually tells apart two listings that
                                          otherwise look identical (same name/size/color) - called out
                                          in its own monospace line rather than folded into the
                                          variant text so it reads as an identifier, not a label. */}
                                      {item.sku ? (
                                        <div className="font-mono text-muted-foreground">SKU: {item.sku}</div>
                                      ) : (
                                        <div className="text-destructive">No SKU set</div>
                                      )}
                                      <MadeToOrderBadge
                                        madeToOrder={item.made_to_order}
                                        soldOutTerms={item.sold_out_terms}
                                        orderedAt={o.created_at}
                                        forBoutique
                                        className="mt-1 min-w-[220px]"
                                      />
                                      {item.customisation && (
                                        <CustomisationDetails customisation={item.customisation} showDays className="mt-1 min-w-[220px]" />
                                      )}
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <span className="text-xs text-muted-foreground">—</span>
                              )}
                            </TableCell>
                            <TableCell className="text-xs whitespace-nowrap">
                              {(() => {
                                // This part's items, coupon share by value for lines without their own.
                                const split = splitGoods(o.items, { subtotal: o.subtotal, discount_amount: o.discount_amount });
                                return split ? (
                                  <div className="space-y-0.5 min-w-[170px]">
                                    <GoodsSplitRows split={split} compact />
                                    <div className="flex justify-between gap-4 border-t border-border pt-0.5 font-medium">
                                      <span>Total</span>
                                      <span>{formatMoney(Number(o.subtotal))}</span>
                                    </div>
                                  </div>
                                ) : (
                                  formatMoney(Number(o.subtotal))
                                );
                              })()}
                            </TableCell>
                            <TableCell>
                              <div>{o.customer_name || "Customer"}</div>
                              {o.shipping_address?.city && (
                                <div className="text-xs text-muted-foreground">
                                  {o.shipping_address.city}, {o.shipping_address.state} {o.shipping_address.pincode}
                                </div>
                              )}
                              {!!o.discount_amount && o.discount_amount > 0 && (
                                <div className="text-xs text-primary">
                                  Coupon{o.discount_code && ` ${o.discount_code}`}: {formatMoney(o.discount_amount)} off your items
                                </div>
                              )}
                            </TableCell>
                            <TableCell className="text-muted-foreground">
                              -{formatMoney(Number(o.commission_amount || 0))}
                            </TableCell>
                            <TableCell className="font-medium">
                              {formatMoney(Number(o.net_payable))}
                              {o.status === "delivered" && (
                                <div className="text-xs font-normal text-muted-foreground whitespace-nowrap">
                                  {o.payout_id
                                    ? "In payout run"
                                    : o.payout_eligible_on
                                      ? `Payout ${formatPayoutDate(o.payout_eligible_on)}`
                                      : null}
                                </div>
                              )}
                            </TableCell>
                            <TableCell>
                              <div className="space-y-2">
                                {/* A new order waits for the boutique: Confirm comes first.
                                    Nothing else confirms an order (client, 27 Nov 2026). */}
                                {o.status === "pending" && (
                                  <Button size="sm" className="flex items-center gap-1" disabled={acceptingOrderId === o.id} onClick={() => void acceptVendorOrder(o)}>
                                    {acceptingOrderId === o.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                                    Confirm order
                                  </Button>
                                )}
                                <Badge className={vendorOrderStatusColors[o.status] || "bg-muted"}>
                                  {vendorOrderStatusLabel(o.status, !!o.via_warehouse)}
                                </Badge>
                              </div>
                              {o.via_warehouse && (
                                <div className="text-[11px] text-muted-foreground mt-1 whitespace-nowrap">Via AllBoutiqs warehouse</div>
                              )}
                              {o.status === "qc_failed" && o.qc_notes && (
                                <div className="text-xs text-destructive mt-1 max-w-[220px]">Inspection: {o.qc_notes}</div>
                              )}
                            </TableCell>
                            <TableCell>
                              {(() => {
                                const shipment = forwardShipmentFor(o.id);
                                if (!shipment || shipment.status === "cancelled") {
                                  if (o.status === "cancelled") {
                                    return <span className="text-xs text-muted-foreground">Cancelled</span>;
                                  }
                                  return (
                                    <div className="space-y-1">
                                      {shipment?.awb_code && (
                                        <div className="text-xs text-destructive max-w-[220px]">
                                          {shipment.status_raw?.startsWith("Pickup cancelled")
                                            ? shipment.status_raw
                                            : "Pickup cancelled by courier"}{" "}
                                          (AWB {shipment.awb_code}) - book again
                                        </div>
                                      )}
                                      {/* Confirmed only by the Confirm button (client, 27 Nov
                                          2026) - shipping never confirms an order. */}
                                      {o.status === "pending" ? (
                                        <span className="text-xs text-muted-foreground">Confirm the order to ship it</span>
                                      ) : o.via_warehouse && !["pending", "confirmed", "processing"].includes(o.status) ? (
                                        <span className="text-xs text-muted-foreground">With the warehouse</span>
                                      ) : (
                                        <>
                                          <ShipNowDialog
                                            vendorOrderId={o.id}
                                            actioning={actioningId === o.id}
                                            checkServiceability={checkServiceability}
                                            shipNow={shipNowAndTrack}
                                            triggerLabel={o.via_warehouse ? "Ship to warehouse" : "Ship Now"}
                                          />
                                          <EwayBillStatusLine
                                            value={ewayBillValue.get(o.id)}
                                            bill={openForwardBill(o.id)}
                                            vendorOrderId={o.id}
                                            orderStatus={o.status}
                                            onRequested={refetchEwayBills}
                                          />
                                          {o.via_warehouse && o.ready_by && (
                                            <div className="text-[11px] text-muted-foreground whitespace-nowrap">
                                              Hand to courier by {formatShortDate(o.ready_by)}
                                            </div>
                                          )}
                                        </>
                                      )}
                                    </div>
                                  );
                                }
                                // A replacement is due: the earlier parcel reached the
                                // warehouse but failed inspection.
                                if (o.via_warehouse && o.status === "confirmed" && shipment.status === "delivered") {
                                  return (
                                    <div className="space-y-1">
                                      <div className="text-xs text-destructive max-w-[220px]">
                                        Previous parcel failed inspection - send a replacement
                                      </div>
                                      <ShipNowDialog
                                        vendorOrderId={o.id}
                                        actioning={actioningId === o.id}
                                        checkServiceability={checkServiceability}
                                        shipNow={shipNowAndTrack}
                                        triggerLabel="Ship replacement to warehouse"
                                      />
                                    </div>
                                  );
                                }
                                return (
                                  <div className="text-xs space-y-1">
                                    {shipment.courier_name || shipment.awb_code ? (
                                      <div className="font-medium">{shipment.courier_name || "Courier assigned"}</div>
                                    ) : (
                                      // A booking from before 24 Nov 2026 made without a courier
                                      // (empty wallet): it will never move. Boutiques only ever
                                      // hear "courier" (client, 27 Nov 2026).
                                      <div className="text-amber-600 max-w-[220px]">
                                        No courier was assigned - press Cancel, then ship again
                                      </div>
                                    )}
                                    {shipment.awb_code && (
                                      <div className="font-mono text-muted-foreground">AWB {shipment.awb_code}</div>
                                    )}
                                    {shipment.status_raw?.startsWith("Test booking") && (
                                      <div className="text-amber-600 max-w-[220px]">{shipment.status_raw}</div>
                                    )}
                                    {billForShipment(shipment.id)?.ewb_number && (
                                      <EwayBillPdfLink bill={billForShipment(shipment.id)!} />
                                    )}
                                    <div className="flex items-center gap-2">
                                      {shipment.label_url && (
                                        <a
                                          href={shipment.label_url}
                                          target="_blank"
                                          rel="noreferrer"
                                          className="text-primary inline-flex items-center gap-0.5 hover:underline"
                                        >
                                          Label <ExternalLink className="h-3 w-3" />
                                        </a>
                                      )}
                                      {["pending", "awb_assigned", "pickup_scheduled"].includes(shipment.status) && (
                                        <button
                                          className="text-destructive inline-flex items-center gap-0.5 hover:underline disabled:opacity-50"
                                          disabled={actioningId === o.id}
                                          onClick={() => cancelShipment(o.id)}
                                        >
                                          <XCircle className="h-3 w-3" /> Cancel
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                );
                              })()}
                            </TableCell>
                            <TableCell>
                              {(() => {
                                const shipment = forwardShipmentFor(o.id);
                                if (!shipment) return null;
                                // No link out to the tracking site: it is Shiprocket's page,
                                // and boutiques never see Shiprocket. History has every scan.
                                return (
                                  <div className="flex items-center gap-2">
                                    <ShipmentTimelineDialog shipmentId={shipment.id} awbCode={shipment.awb_code} />
                                  </div>
                                );
                              })()}
                            </TableCell>
                            <TableCell>
                              {/* Read-only - RLS scopes this to refunds on the vendor's own
                                  sale in this order. Vendors can't trigger a refund, only
                                  see one an admin already processed. Compact summary here,
                                  not the full card - "Details" opens the full breakdown. */}
                              <RefundSummaryCell orderId={o.order_id} vendorOrderId={o.id} version={o.status} />
                              {/* The boutique can cancel its part until the courier picks it
                                  up; the customer gets a full refund (client, 27 Nov 2026). */}
                              {isPartCancellableByCustomer(o.status) && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="mt-2 flex items-center gap-1 border-destructive/40 text-destructive hover:bg-destructive/5 hover:text-destructive"
                                  onClick={() => setCancellingOrder(o)}
                                >
                                  <XCircle className="h-3.5 w-3.5" />
                                  Cancel order
                                </Button>
                              )}
                            </TableCell>
                            <TableCell>
                              <InvoiceDownloadButton
                                vendorOrderId={o.id}
                                paymentStatus={o.payment_status ?? "pending"}
                                paymentMethod={o.payment_method}
                                vendorOrderStatus={o.status}
                              />
                              {mayHaveCreditNote(o.status) && <CreditNoteButton vendorOrderId={o.id} />}
                            </TableCell>
                            <RecordDateCells created={o.created_at} updated={o.updated_at} />
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
                <PaginationBar
                  page={orderPage}
                  totalPages={orderTotalPages}
                  onPageChange={setOrderPage}
                  totalItems={totalOrders}
                  pageSize={orderPageSize}
                />
              </CardContent>
            </Card>
          </TabsContent>

          {/* Returns Tab - read-only, RLS scopes visibility to this vendor's own items; approval stays admin-only */}
          <TabsContent value="returns" className="space-y-6">
            <ReturnManagement vendorView />
          </TabsContent>

          {/* Reports Tab - completed orders and every charge (Extra list H + I) */}
          <TabsContent value="reports">
            <VendorReports vendorId={vendor.id} />
          </TabsContent>

          {/* Payouts Tab */}
          {/* Payouts - one sub-tab per job instead of every card stacked on
              one long page. The statement covers all of them, so it sits
              beside the sub-tabs. */}
          <TabsContent value="payouts">
            <Tabs value={payoutSub} onValueChange={setPayoutSub} className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <TabsList className="flex flex-wrap h-auto justify-start">
                  <TabsTrigger value="overview" className="flex items-center gap-1">
                    <Wallet className="h-4 w-4" />
                    Overview
                  </TabsTrigger>
                  <TabsTrigger value="history" className="flex items-center gap-1">
                    <History className="h-4 w-4" />
                    Payout history
                  </TabsTrigger>
                  <TabsTrigger value="cod" className="flex items-center gap-1">
                    <Banknote className="h-4 w-4" />
                    Cash on Delivery
                  </TabsTrigger>
                  <TabsTrigger value="invoices" className="flex items-center gap-1">
                    <Receipt className="h-4 w-4" />
                    Fee invoices
                  </TabsTrigger>
                  <TabsTrigger value="account" className="flex items-center gap-1">
                    <Landmark className="h-4 w-4" />
                    Bank details
                    {(!hasPayoutAccount ||
                      vendor.payout_account_status === "not_setup" ||
                      vendor.payout_account_status === "needs_update") && (
                      <AlertTriangle className="h-3.5 w-3.5 text-destructive" aria-label="Needs attention" />
                    )}
                  </TabsTrigger>
                </TabsList>
                <StatementDownload />
              </div>

              <TabsContent value="overview">
                <VendorPayoutStages
                  view="overview"
                  vendorId={vendor.id}
                  orders={orders}
                  hasPayoutAccount={hasPayoutAccount}
                  accountStatus={vendor.payout_account_status}
                  onOpenBankDetails={() => setPayoutSub("account")}
                />
              </TabsContent>
              <TabsContent value="history">
                <VendorPayoutStages
                  view="history"
                  vendorId={vendor.id}
                  orders={orders}
                  hasPayoutAccount={hasPayoutAccount}
                  accountStatus={vendor.payout_account_status}
                />
              </TabsContent>
              <TabsContent value="cod">
                <CodTrackingCard vendorId={vendor.id} />
              </TabsContent>
              <TabsContent value="invoices">
                <FeeInvoicesCard vendorId={vendor.id} />
              </TabsContent>
              <TabsContent value="account">
                <Card data-focus-id="account">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Landmark className="h-5 w-5" /> Payout details
                    </CardTitle>
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm text-muted-foreground">Where we send your earnings.</p>
                      <PayoutAccountStatusBadge status={hasPayoutAccount ? vendor.payout_account_status : "not_setup"} />
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4 max-w-xl">
                    <div className="space-y-2">
                      <Label htmlFor="po-name">Account holder name</Label>
                      <Input
                        id="po-name"
                        value={payoutAccount.account_holder_name}
                        aria-invalid={!!payoutErrors.account_holder_name}
                        onChange={(e) => setPayoutField("account_holder_name", e.target.value)}
                      />
                      {payoutError("account_holder_name")}
                    </div>
                    <div className="grid sm:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="po-acc">Bank account number</Label>
                        <Input
                          id="po-acc"
                          value={payoutAccount.bank_account_number}
                          aria-invalid={!!payoutErrors.bank_account_number}
                          onChange={(e) => setPayoutField("bank_account_number", e.target.value)}
                        />
                        {payoutError("bank_account_number")}
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="po-ifsc">IFSC code</Label>
                        <Input
                          id="po-ifsc"
                          value={payoutAccount.bank_ifsc}
                          aria-invalid={!!payoutErrors.bank_ifsc}
                          onChange={(e) => setPayoutField("bank_ifsc", e.target.value.toUpperCase())}
                        />
                        {payoutError("bank_ifsc")}
                      </div>
                    </div>
                    {payoutAccountChanged && (
                      <div className="grid sm:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label htmlFor="po-acc-confirm">Confirm account number</Label>
                          {/* Paste is blocked so the number really is typed twice. */}
                          <Input
                            id="po-acc-confirm"
                            inputMode="numeric"
                            autoComplete="off"
                            placeholder="Type the account number again"
                            value={payoutAccountConfirm}
                            aria-invalid={!!payoutErrors.bank_account_confirm}
                            onChange={(e) => {
                              setPayoutAccountConfirm(e.target.value);
                              setPayoutErrors((er) => (er.bank_account_confirm ? { ...er, bank_account_confirm: undefined } : er));
                            }}
                            onPaste={(e) => e.preventDefault()}
                            onDrop={(e) => e.preventDefault()}
                          />
                          {payoutError("bank_account_confirm")}
                        </div>
                      </div>
                    )}
                    <div className="space-y-2">
                      <Label htmlFor="po-bank">Bank name</Label>
                      <Input
                        id="po-bank"
                        value={payoutAccount.bank_name}
                        onChange={(e) => setPayoutAccount((f) => ({ ...f, bank_name: e.target.value }))}
                      />
                    </div>
                    <div className="grid sm:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="po-pan">PAN</Label>
                        <Input
                          id="po-pan"
                          value={payoutAccount.pan}
                          maxLength={10}
                          placeholder="ABCDE1234F"
                          aria-invalid={!!payoutErrors.pan}
                          onChange={(e) => setPayoutField("pan", e.target.value.toUpperCase())}
                        />
                        {payoutError("pan")}
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="po-legal">Legal business name (if different)</Label>
                        <Input
                          id="po-legal"
                          value={payoutAccount.legal_business_name}
                          placeholder="As on PAN / GST"
                          onChange={(e) => setPayoutAccount((f) => ({ ...f, legal_business_name: e.target.value }))}
                        />
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label>Business type</Label>
                      <Select
                        value={payoutAccount.business_type}
                        onValueChange={(v) => setPayoutAccount((f) => ({ ...f, business_type: v }))}
                      >
                        <SelectTrigger className="w-full sm:w-64">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {BUSINESS_TYPES.map((t) => (
                            <SelectItem key={t} value={t}>
                              {businessTypeLabel(t)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    {RAZORPAYX_PAYOUTS_ENABLED ? (
                      <>
                        <BankVerificationStatus check={bankCheck} />
                        <p className="text-xs text-muted-foreground">
                          Payouts are sent automatically through Razorpay. Your bank details and PAN are shared with Razorpay
                          only to verify your account and pay you.
                        </p>
                      </>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        AllBoutiqs pays you by bank transfer to this account on every payout day, for orders whose
                        return window has closed.
                      </p>
                    )}
                    {showPayoutSave && (
                      <Button onClick={savePayoutAccount} disabled={payoutSaving}>
                        {payoutSaving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                        Save payout details
                      </Button>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>
          </TabsContent>
        </Tabs>
      </div>

      <VendorSettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        vendor={vendor}
        onSaved={refreshVendor}
      />

      {cancellingOrder && (
        <VendorCancelOrderDialog
          order={cancellingOrder}
          open={!!cancellingOrder}
          onOpenChange={(open) => {
            if (!open) setCancellingOrder(null);
          }}
          onCancelled={() => {
            const id = cancellingOrder.id;
            setOrders((previous) => previous.map((item) => (item.id === id ? { ...item, status: "cancelled" } : item)));
          }}
        />
      )}

      <Footer />
    </div>
  );
}
