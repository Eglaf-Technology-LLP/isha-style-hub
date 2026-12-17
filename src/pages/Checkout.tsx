import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { deliveryDateLabel, fetchCartDeliveryDate } from "@/components/CartShippingEstimate";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  ShoppingBag,
  Truck,
  CreditCard,
  Banknote,
  Tag,
  X,
  Loader2,
  LogIn,
  MapPin,
  CalendarClock,
  Lock,
  ShieldCheck,
  Package,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { useCartStore, CartItem, cartLineKey } from "@/stores/cartStore";
import { useBuyNowStore } from "@/stores/buyNowStore";
import { openRazorpayCheckout } from "@/lib/razorpay";
import { pixelInitiateCheckout } from "@/lib/metaPixel";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { invokeEdgeFunction } from "@/lib/invokeEdgeFunction";
import { CustomisationDetails } from "@/components/CustomisationDetails";
import { Link } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useSavedAddresses, SavedAddress } from "@/hooks/useSavedAddresses";
import { addressDefaults, useProfile } from "@/hooks/useProfile";
import { InlineSignInForm } from "@/components/auth/InlineSignInForm";
import { StateSelect } from "@/components/StateSelect";
import { normalizeState } from "@/lib/indianStates";
import { useCustomerShipping } from "@/hooks/useCustomerShipping";
import { usePlatformRates } from "@/hooks/usePlatformRates";
import { CheckoutShell } from "@/components/storefront/checkout/CheckoutShell";
import { CheckoutTermsNote } from "@/components/storefront/checkout/CheckoutTermsNote";
import { AddressLine1Input } from "@/components/AddressLine1Input";
import { ADDRESS_LINE1_LOCKED, addressLine1Ok } from "@/lib/addressLine1";
import { SmartImage } from "@/components/storefront/SmartImage";
import { BrandPlaceholder } from "@/components/storefront/BrandPlaceholder";
import { cn } from "@/lib/utils";
import { FreeDeliveryBadge } from "@/components/storefront/FreeDeliveryBadge";
import { cartStockProblemText, useSyncCartPrices } from "@/hooks/useSyncCartPrices";
import { usePincodeAutofill } from "@/lib/pincode";
import { formatINR, orderRef } from "@/lib/format";
import { useCategoryGstRules } from "@/lib/gst";
import { splitGoods } from "@/lib/orderAmounts";
import { customisationPrice } from "@/lib/customisation";
import { MadeToOrderLineNote } from "@/components/MadeToOrderNote";
import { groupKeyOf, stockLinesFirst } from "@/lib/cartSplit";
import { isLimitedCoupon, listNames, splitCouponDiscount, type CouponLine } from "@/lib/coupons";
import { clearPendingPayment, readPendingPayment, savePendingPayment } from "@/lib/pendingPayment";
import { OrderPlacedSummary } from "@/components/storefront/checkout/OrderPlacedSummary";
import { CheckoutLineRules } from "@/components/storefront/checkout/CheckoutLineRules";
import { useReturnWindowHours } from "@/hooks/useReturnWindowHours";
import { useWallet } from "@/hooks/useWallet";
import { Checkbox } from "@/components/ui/checkbox";
import { uuid } from "@/lib/uuid";
import { ConsentFields, CONSENT_REQUIRED_MESSAGE } from "@/components/auth/ConsentFields";
import { LEGAL_UPDATED } from "@/lib/legal";
import {
  checkoutSession,
  guestContactProblem,
  handOverGuestOrder,
  readGuestPlaced,
  saveGuestPlaced,
} from "@/lib/guestCheckout";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Every price on this page used .toFixed(0) independently, which is fine
// for the common whole-rupee case but silently lies once a steep discount
// (or anything else) leaves a fractional remainder: subtotal ₹999 minus a
// 99.99% discount is really ₹998.90 off, ₹0.10 still due - rounding each
// figure to the nearest whole rupee on its own showed "Discount ₹999" and
// "Total ₹0" side by side, which don't even reconcile with each other and
// hide that anything is still owed. Whole-rupee amounts still render clean
// (no forced ".00"); only a genuine fractional amount shows its paise.

// Razorpay rejects any order below ₹1 (their real, documented minimum) -
// a steep enough discount (e.g. a near-100% coupon) can legitimately bring
// the payable total below that floor. Without this, "Pay Online" silently
// fails with an unhelpful generic error since create-razorpay-order's own
// request to Razorpay gets rejected server-side. COD has no such floor and
// already handles a sub-₹1 total fine, so steer there instead of failing.
const MIN_ONLINE_PAYMENT_AMOUNT = 1;
// Razorpay's per-transaction ceiling for our account: checked 2026-11-06,
// ₹5,00,000 creates an order and ₹5,00,001 is refused (create-razorpay-order
// then fails with a generic error). Razorpay raises it on request - set
// VITE_RAZORPAY_MAX_AMOUNT to the new figure when they do.
const MAX_ONLINE_PAYMENT_AMOUNT = Number(import.meta.env.VITE_RAZORPAY_MAX_AMOUNT) || 500000;

// A payment that came through after its checkout had been released as
// unpaid: the server refunds it automatically (lateCapture.ts).
const LATE_PAYMENT_MESSAGE =
  "Your payment came through after the checkout had timed out, so no order was placed. It is being refunded to your original payment method (usually 5-7 working days). Your cart is saved - you can place the order again.";

// 2.9.1: the client's exact words when Razorpay is closed or the payment
// fails. No order is placed and the cart stays as it was.
const PAYMENT_NOT_COMPLETED = "Payment not completed – please try again";
// Under "Pay" while a size in the order is sold out (useSyncCartPrices).
const SOLD_OUT_IN_ORDER = "A size in your order is sold out – remove it, or go back to your bag to pick another size.";

interface Discount {
  id: string;
  code: string;
  name: string;
  discount_type: "percentage" | "fixed_amount";
  discount_value: number;
  min_order_amount: number;
  category_ids: string[] | null;
  product_ids: string[] | null;
  vendor_id: string | null;
  // Names of category_ids, for "On Kurti and Lehenga only".
  categoryNames: string[];
}

interface VendorShippingInfo {
  id: string;
  name: string;
  shipping_flat_rate: number;
  free_shipping_threshold: number | null;
  commission_rate: number;
  cod_enabled: boolean;
  returns_enabled: boolean;
}

// Products with no vendor (legacy/platform-owned) fall back to this default
// instead of a real vendor's own shipping/commission settings.
const PLATFORM_SHIPPING = { flatRate: 99, threshold: 999 };
const PLATFORM_GROUP_KEY = "__platform__";

interface VendorOrderGroup {
  vendorId: string | null;
  vendorName: string | null;
  commissionRate: number;
  items: CartItem[];
  subtotal: number;
  shippingCost: number;
}

export default function Checkout() {
  const navigate = useNavigate();
  // "Buy Now" checks out only that one item and leaves the cart alone
  // (Developer Corrections Part 8, 18); otherwise it's the cart.
  const [searchParams] = useSearchParams();
  const cart = useCartStore();
  // One piece can be two lines: from stock and made to order (lib/cartSplit.ts).
  const buyNowLines = useBuyNowStore((s) => s.items);
  const buyNowOldItem = useBuyNowStore((s) => s.item);
  const buyNowItems = useMemo(
    () => (buyNowLines?.length ? buyNowLines : buyNowOldItem ? [buyNowOldItem] : []),
    [buyNowLines, buyNowOldItem],
  );
  const clearBuyNow = useBuyNowStore((s) => s.clear);
  const buyNow = searchParams.get("buy") === "now" && buyNowItems.length > 0;
  // The confirmation lives in the address (?placed=<order id>), so a refresh
  // shows the same order summary instead of an empty cart (Extra list G).
  const placedId = searchParams.get("placed");
  const items = useMemo(() => (buyNow ? buyNowItems : cart.items), [buyNow, buyNowItems, cart.items]);
  const subtotal = items.reduce((sum, i) => sum + parseFloat(i.price.amount) * i.quantity, 0);
  const clearCart = buyNow ? clearBuyNow : cart.clearCart;
  // Meta Pixel InitiateCheckout, once per visit to checkout with something
  // to buy (the cart, or the Buy Now piece) - not on the order-placed page.
  const pixelCheckoutSent = useRef(false);
  useEffect(() => {
    if (pixelCheckoutSent.current || placedId || items.length === 0) return;
    pixelCheckoutSent.current = true;
    pixelInitiateCheckout(items);
  }, [items, placedId]);
  const { user, sessionUser, loading: authLoading } = useAuth();
  // Not signed in: no Sign-in page any more (client, 15 Dec 2026, point 1).
  // The shopper checks out as a guest; the placed order goes to the account
  // with this mobile number (else this email, else a new one), without
  // signing them in (src/lib/guestCheckout.ts).
  const guest = !user;
  const [guestTerms, setGuestTerms] = useState(false);
  const [guestMarketing, setGuestMarketing] = useState(false);
  const [guestTermsError, setGuestTermsError] = useState<string | null>(null);
  const [showSignIn, setShowSignIn] = useState(false);
  // Cash on Delivery without signing in: off until the client switches it on
  // (platform_settings.guest_cod_enabled; the database checks it too).
  const [guestCodEnabled, setGuestCodEnabled] = useState(false);
  useEffect(() => {
    if (!guest) return;
    supabase
      .from("platform_settings")
      .select("guest_cod_enabled")
      .limit(1)
      .maybeSingle()
      .then(({ data }) => setGuestCodEnabled(!!data?.guest_cod_enabled));
  }, [guest]);
  // Refunds the customer took as wallet balance pay first, up to the whole
  // order. On by default whenever there's a balance; they can switch it off.
  const wallet = useWallet(user?.id);
  const [payFromWallet, setPayFromWallet] = useState(true);
  const walletOn = payFromWallet && (wallet.balance ?? 0) > 0;
  const {
    addresses: savedAddresses,
    loading: addressesLoading,
    defaultAddress,
    addAddress,
  } = useSavedAddresses();
  const { profile } = useProfile();

  const [customerInfo, setCustomerInfo] = useState({
    name: "",
    email: "",
    phone: "",
  });

  const [shippingAddress, setShippingAddress] = useState({
    address_line1: "",
    address_line2: "",
    city: "",
    state: "",
    pincode: "",
    country: "India",
  });
  // City and state from the PIN code; the customer can still change them.
  usePincodeAutofill(shippingAddress.pincode, shippingAddress, (patch) =>
    setShippingAddress((prev) => ({ ...prev, ...patch })),
  );

  // "new" means the fields below are a fresh entry; any other value is the
  // id of the saved_addresses row currently populating them.
  const [selectedAddressId, setSelectedAddressId] = useState<string>("new");
  const [addressPrefilled, setAddressPrefilled] = useState(false);

  // "emi" is a Razorpay payment that opens straight to EMI plans; orders
  // and payments still record it as "razorpay".
  const { shippingCharged } = useCustomerShipping();
  // Today's prices for what's in the cart (they may have changed since it was
  // added), and its stock: a sold-out size the boutique doesn't make to order
  // blocks paying (client, 28 Nov 2026).
  const { stockProblem, hasStockProblem } = useSyncCartPrices(!buyNow);
  const platformRates = usePlatformRates();
  // Pay Online by default (Developer Corrections Part 8, 20).
  const [paymentChoice, setPaymentChoice] = useState<"cod" | "razorpay" | "emi">("razorpay");
  const paymentMethod: "cod" | "razorpay" = paymentChoice === "cod" ? "cod" : "razorpay";
  const [codOffProducts, setCodOffProducts] = useState<string[]>([]);
  // Each product's rules for the order summary (A23.2): Made to Order,
  // returnable, Cash on Delivery - and when a made-to-order line ships.
  const [productRules, setProductRules] = useState<
    Record<string, { made_to_order: boolean; is_returnable: boolean; cod_available: boolean }>
  >({});
  const [shipsByForLine, setShipsByForLine] = useState<Record<string, string | null>>({});
  const returnHours = useReturnWindowHours();
  const [emiMethods, setEmiMethods] = useState<{
    card: boolean;
    cardless: boolean;
    paylater: boolean;
    min_amount: number | null;
  } | null>(null);
  const [discountCode, setDiscountCode] = useState("");
  const [appliedDiscount, setAppliedDiscount] = useState<Discount | null>(null);
  const [isValidatingDiscount, setIsValidatingDiscount] = useState(false);
  // Each cart product's category: for coupons limited to categories, and for
  // the GST line in the price break-up.
  const [categoryByProduct, setCategoryByProduct] = useState<Record<string, string | null>>({});
  const [isPlacingOrder, setIsPlacingOrder] = useState(false);
  // A payment from before a reload being looked up (see pendingPayment.ts).
  const [paymentCheck, setPaymentCheck] = useState<"checking" | "processing" | null>(null);
  const [notes, setNotes] = useState("");

  // Prefill email once we know who's signed in, and default the address
  // picker to the user's saved default address the first time it loads -
  // both one-time, so later edits (including switching back to "new") aren't
  // clobbered by a re-render.
  useEffect(() => {
    if (user?.email) {
      setCustomerInfo((prev) => (prev.email ? prev : { ...prev, email: user.email! }));
    }
  }, [user]);

  const applySavedAddress = (address: SavedAddress) => {
    setCustomerInfo((prev) => ({ ...prev, name: address.full_name, phone: address.phone }));
    setShippingAddress((prev) => ({
      ...prev,
      address_line1: address.address_line_1,
      address_line2: address.address_line_2 || "",
      city: address.city,
      state: address.state,
      pincode: address.pincode,
    }));
    setSelectedAddressId(address.id);
  };

  useEffect(() => {
    if (addressPrefilled) return;
    if (defaultAddress) {
      applySavedAddress(defaultAddress);
      setAddressPrefilled(true);
      return;
    }
    // No saved address yet (the first one): name and mobile number from the
    // profile, still editable (client, 16 Nov 2026).
    if (user && !addressesLoading && savedAddresses.length === 0 && profile) {
      const { name, phone } = addressDefaults(user, profile);
      setCustomerInfo((prev) => ({ ...prev, name: prev.name || name, phone: prev.phone || phone }));
      setAddressPrefilled(true);
    }
  }, [defaultAddress, addressPrefilled, user, addressesLoading, savedAddresses.length, profile]);

  const handleAddressPick = (value: string) => {
    if (value === "new") {
      setCustomerInfo((prev) => ({ ...prev, name: "", phone: "" }));
      setShippingAddress((prev) => ({
        ...prev,
        address_line1: "",
        address_line2: "",
        city: "",
        state: "",
        pincode: "",
      }));
      setSelectedAddressId("new");
      return;
    }
    const address = savedAddresses.find((a) => a.id === value);
    if (address) applySavedAddress(address);
  };

  // Best-effort dedup so re-ordering with an unchanged address never spawns
  // a duplicate saved_addresses row, while any edited or first-time entry
  // does get saved for next time.
  const saveAddressIfNew = async () => {
    const norm = (s: string) => s.trim().toLowerCase();
    const matchesExisting = savedAddresses.some(
      (a) =>
        norm(a.full_name) === norm(customerInfo.name) &&
        norm(a.phone) === norm(customerInfo.phone) &&
        norm(a.address_line_1) === norm(shippingAddress.address_line1) &&
        norm(a.address_line_2 || "") === norm(shippingAddress.address_line2) &&
        norm(a.city) === norm(shippingAddress.city) &&
        normalizeState(a.state) === normalizeState(shippingAddress.state) &&
        norm(a.pincode) === norm(shippingAddress.pincode)
    );
    if (matchesExisting) return;

    await addAddress({
      label: "",
      full_name: customerInfo.name,
      phone: customerInfo.phone,
      address_line_1: shippingAddress.address_line1,
      address_line_2: shippingAddress.address_line2 || undefined,
      city: shippingAddress.city,
      state: normalizeState(shippingAddress.state),
      pincode: shippingAddress.pincode,
      is_default: savedAddresses.length === 0,
    });
  };

  // Each vendor sets their own shipping rate/threshold, so the cart is
  // grouped by vendor and shipping is computed per group. Items with no
  // vendor (legacy/platform-owned products) fall back to a flat default.
  const [vendorInfo, setVendorInfo] = useState<Record<string, VendorShippingInfo>>({});

  // Products whose listing has Cash on Delivery switched off, and each
  // product's rules for the order summary.
  useEffect(() => {
    const productIds = [...new Set(items.map((i) => i.productId))];
    if (productIds.length === 0) {
      setCodOffProducts([]);
      setProductRules({});
      return;
    }
    supabase
      .from("products")
      .select("id, name, cod_available, is_returnable, made_to_order")
      .in("id", productIds)
      .then(({ data, error }) => {
        if (error) {
          console.error("Error fetching Cash on Delivery availability:", error);
          return;
        }
        setCodOffProducts((data || []).filter((p) => p.cod_available === false).map((p) => p.name));
        setProductRules(
          Object.fromEntries(
            (data || []).map((p) => [
              p.id,
              { made_to_order: !!p.made_to_order, is_returnable: p.is_returnable !== false, cod_available: p.cod_available !== false },
            ]),
          ),
        );
      });
  }, [items]);

  // "Ships by" for each made-to-order line (a Made to Order listing or a
  // sold-out size made to order): the same server estimate as the product
  // page's, without a PIN code - when it leaves for the customer.
  const shipsByKey = (i: CartItem) => `${i.productId}|${!!i.soldOutTerms}|${!!i.customisation}`;
  const madeToOrderLinesKey = items
    .filter((i) => i.vendorId && (productRules[i.productId]?.made_to_order || i.soldOutTerms))
    .map((i) => `${i.vendorId}|${shipsByKey(i)}`)
    .sort()
    .join(",");
  useEffect(() => {
    if (!madeToOrderLinesKey) return;
    let cancelled = false;
    for (const line of [...new Set(madeToOrderLinesKey.split(","))]) {
      const [vendorId, productId, soldOut, customised] = line.split("|");
      invokeEdgeFunction<{ ships_by_date?: string | null }>("shiprocket-estimate-delivery", {
        vendor_id: vendorId,
        items: [
          {
            product_id: productId,
            quantity: 1,
            customised: customised === "true",
            ...(soldOut === "true" ? { sold_out_made_to_order: true } : {}),
          },
        ],
      }).then(({ data }) => {
        if (!cancelled) setShipsByForLine((m) => ({ ...m, [`${productId}|${soldOut}|${customised}`]: data?.ships_by_date ?? null }));
      });
    }
    return () => {
      cancelled = true;
    };
  }, [madeToOrderLinesKey]);

  // EMI is offered only once it's switched on for our Razorpay account
  // (signed in or not).
  useEffect(() => {
    supabase.functions.invoke("razorpay-payment-methods").then(({ data }) => {
      if (data?.emi) setEmiMethods(data.emi);
    });
  }, []);

  useEffect(() => {
    const vendorIds = Array.from(
      new Set(items.map((i) => i.vendorId).filter((v): v is string => !!v))
    );
    if (vendorIds.length === 0) {
      setVendorInfo({});
      return;
    }
    supabase
      .from("vendors")
      .select("id, name, shipping_flat_rate, free_shipping_threshold, commission_rate, cod_enabled, returns_enabled")
      .in("id", vendorIds)
      .then(({ data, error }) => {
        if (error) {
          console.error("Error fetching vendor shipping info:", error);
          return;
        }
        const map: Record<string, VendorShippingInfo> = {};
        (data || []).forEach((v) => {
          map[v.id] = v;
        });
        setVendorInfo(map);
      });
  }, [items]);

  const vendorGroups = useMemo<VendorOrderGroup[]>(() => {
    const buckets = new Map<string, CartItem[]>();
    for (const item of items) {
      const key = item.vendorId ?? PLATFORM_GROUP_KEY;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key)!.push(item);
    }

    return Array.from(buckets.entries()).map(([key, groupItems]) => {
      const groupSubtotal = groupItems.reduce(
        (sum, i) => sum + parseFloat(i.price.amount) * i.quantity,
        0
      );

      if (key === PLATFORM_GROUP_KEY) {
        const shipping =
          !shippingCharged || groupSubtotal >= PLATFORM_SHIPPING.threshold ? 0 : PLATFORM_SHIPPING.flatRate;
        return {
          vendorId: null,
          vendorName: null,
          commissionRate: 0,
          items: groupItems,
          subtotal: groupSubtotal,
          shippingCost: shipping,
        };
      }

      const info = vendorInfo[key];
      const flatRate = info?.shipping_flat_rate ?? PLATFORM_SHIPPING.flatRate;
      const threshold = info ? info.free_shipping_threshold : PLATFORM_SHIPPING.threshold;
      // Admin's shipping switch archived = no shipping charge for anyone.
      const shipping = !shippingCharged || (threshold !== null && groupSubtotal >= threshold) ? 0 : flatRate;

      return {
        vendorId: key,
        vendorName: info?.name ?? "Store",
        commissionRate: info?.commission_rate ?? Number(platformRates.current?.marketplace_commission_pct ?? 10),
        items: groupItems,
        subtotal: groupSubtotal,
        shippingCost: shipping,
      };
    });
  }, [items, vendorInfo, shippingCharged, platformRates.current]);

  const shippingCost = vendorGroups.reduce((sum, g) => sum + g.shippingCost, 0);

  // Whole-cart delivery date for the address's pincode: slowest boutique
  // (preparation + courier to the AllBoutiqs warehouse) + 1 working day at the
  // warehouse + courier to the customer. Saved on the order as the date shown.
  const [deliveryEta, setDeliveryEta] = useState<string | null>(null);
  const etaVendorItems = useMemo(() => {
    const map = new Map<string, { productId: string; quantity: number; customised?: boolean; soldOutMadeToOrder?: boolean }[]>();
    for (const item of items) {
      if (!item.vendorId) continue;
      map.set(item.vendorId, [
        ...(map.get(item.vendorId) ?? []),
        {
          productId: item.productId,
          quantity: item.quantity,
          customised: !!item.customisation,
          soldOutMadeToOrder: !!item.soldOutTerms,
        },
      ]);
    }
    return map;
  }, [items]);
  useEffect(() => {
    const pin = shippingAddress.pincode;
    if (!/^\d{6}$/.test(pin) || etaVendorItems.size === 0) {
      setDeliveryEta(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      fetchCartDeliveryDate(pin, etaVendorItems).then((date) => {
        if (!cancelled) setDeliveryEta(date);
      });
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [shippingAddress.pincode, etaVendorItems]);

  // A coupon comes off only the lines it covers (its categories, products,
  // boutique - Extra list D); each line's share is saved with the order.
  const couponLines = useMemo<CouponLine[]>(
    () =>
      items.map((i) => ({
        key: cartLineKey(i),
        productId: i.productId,
        vendorId: i.vendorId,
        categoryId: categoryByProduct[i.productId] ?? null,
        amount: parseFloat(i.price.amount) * i.quantity,
      })),
    [items, categoryByProduct],
  );
  const coupon = useMemo(
    () => (appliedDiscount ? splitCouponDiscount(appliedDiscount, couponLines) : null),
    [appliedDiscount, couponLines],
  );
  const discountAmount = coupon?.total ?? 0;
  const goodsDue = Math.round((subtotal - discountAmount + shippingCost) * 100) / 100;

  // 2.9.2: product value and GST on separate lines, and any customisation
  // charge on its own (before GST). Prices include GST; the GST is what the
  // tax invoice will charge on each line after its coupon share, to the
  // paisa (no rounding to rupees). Product value is the rest of the items' price, so product value
  // + customisation + GST - coupon is exactly what the items cost.
  const gstRules = useCategoryGstRules();
  const gstReady = !gstRules.loading && items.every((i) => i.productId in categoryByProduct);
  const {
    productValue,
    customisation: customisationValue,
    gst: gstAmount,
  } = splitGoods(
    items.map((i) => ({
      price: parseFloat(i.price.amount),
      quantity: i.quantity,
      discount: coupon?.perLine.get(cartLineKey(i)) ?? 0,
      customisation: customisationPrice(i.customisation),
      rule: gstRules.ruleFor(categoryByProduct[i.productId]),
    })),
  );

  // Cash on Delivery fee (client, 13 Nov 2026): 3% of what each boutique
  // part comes to (its goods less its coupon share plus its shipping) + 18%
  // GST on that fee - worked out by the server (shiprocket-cod-charge, the
  // same sum price_order makes), which also checks a courier collects cash
  // at this PIN code. Paid by the customer, shown on the COD option and
  // added to the total when chosen.
  const [codQuote, setCodQuote] = useState<{
    status: "idle" | "loading" | "ready" | "unavailable" | "error";
    amount: number;
    fee: number;
    gst: number;
    pct: number | null;
  }>({ status: "idle", amount: 0, fee: 0, gst: 0, pct: null });
  // One entry per boutique part, as a stable key for the effect below.
  const codGroupsKey = useMemo(
    () =>
      JSON.stringify(
        vendorGroups
          .filter((g) => g.vendorId)
          .map((g) => ({
            vendor_id: g.vendorId,
            goods_due:
              Math.round(
                (g.subtotal -
                  g.items.reduce((sum, i) => sum + (coupon?.perLine.get(cartLineKey(i)) ?? 0), 0) +
                  g.shippingCost) *
                  100,
              ) / 100,
            items: g.items.map((i) => ({ product_id: i.productId, quantity: i.quantity })),
          })),
      ),
    [vendorGroups, coupon],
  );
  useEffect(() => {
    const pin = shippingAddress.pincode;
    const groups = JSON.parse(codGroupsKey) as unknown[];
    if (!/^[1-9]\d{5}$/.test(pin) || groups.length === 0) {
      setCodQuote({ status: "idle", amount: 0, fee: 0, gst: 0, pct: null });
      return;
    }
    let cancelled = false;
    setCodQuote((q) => ({ ...q, status: "loading" }));
    const timer = setTimeout(async () => {
      const { data } = await invokeEdgeFunction<{
        available: boolean;
        cod_charge: number | null;
        cod_fee?: number;
        cod_fee_gst?: number;
        cod_fee_pct?: number;
      }>("shiprocket-cod-charge", {
        delivery_pincode: pin,
        order_value: goodsDue,
        groups,
      });
      if (cancelled) return;
      if (!data) setCodQuote({ status: "error", amount: 0, fee: 0, gst: 0, pct: null });
      else if (!data.available || data.cod_charge == null)
        setCodQuote({ status: "unavailable", amount: 0, fee: 0, gst: 0, pct: null });
      else
        setCodQuote({
          status: "ready",
          amount: Number(data.cod_charge),
          fee: Number(data.cod_fee ?? 0),
          gst: Number(data.cod_fee_gst ?? 0),
          pct: data.cod_fee_pct == null ? null : Number(data.cod_fee_pct),
        });
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [shippingAddress.pincode, codGroupsKey, goodsDue]);
  const codFeeLabel = `Cash on Delivery fee${codQuote.pct != null ? ` (${codQuote.pct}% + GST)` : ""}`;
  const codFee = paymentMethod === "cod" && codQuote.status === "ready" ? codQuote.amount : 0;
  const total = goodsDue + codFee;
  // Paid from the wallet, and what's left to pay now. A whole-wallet order
  // needs no other payment (saved as payment_method "wallet").
  const walletUse = walletOn ? Math.min(wallet.balance ?? 0, total) : 0;
  const payNow = Math.round((total - walletUse) * 100) / 100;
  const paidByWallet = walletUse > 0 && payNow <= 0;
  const belowOnlineMinimum = payNow > 0 && payNow < MIN_ONLINE_PAYMENT_AMOUNT;
  const aboveOnlineMaximum = payNow > MAX_ONLINE_PAYMENT_AMOUNT;
  const onlineUnavailable = belowOnlineMinimum || aboveOnlineMaximum;
  const onlineUnavailableText = belowOnlineMinimum
    ? `Not available below ${formatINR(MIN_ONLINE_PAYMENT_AMOUNT)}`
    : `Not available above ${formatINR(MAX_ONLINE_PAYMENT_AMOUNT)} per order`;

  // COD is a single payment method for the whole cart, not per-item - if
  // any boutique in the cart has turned it off, or any product's listing
  // doesn't allow it, it can't be offered for this checkout at all. Missing
  // info (not loaded yet) defaults to available rather than flashing the
  // option away and back. The database enforces the same rule on order lines.
  const codOffVendors = vendorGroups
    .filter((g) => g.vendorId && vendorInfo[g.vendorId]?.cod_enabled === false)
    .map((g) => g.vendorName ?? "A boutique");
  // No courier collects cash at this PIN code.
  const codOffAtPin = codQuote.status === "unavailable";
  // A sold-out size the boutique makes to order is paid online (the database
  // refuses it on Cash on Delivery too).
  // The wallet doesn't hide Cash on Delivery any more (user, 24 Nov 2026:
  // every valid way to pay stays on screen). The courier still can't collect
  // "the rest" of a part-wallet order (apply_wallet_to_order agrees), so
  // picking Cash on Delivery switches the wallet off, and switching the
  // wallet on moves Cash on Delivery to online payment.
  const codOffMadeToOrder = [...new Set(items.filter((i) => i.soldOutTerms).map((i) => i.productName))];
  const codOffForOrder =
    codOffVendors.length > 0 || codOffProducts.length > 0 || codOffMadeToOrder.length > 0 || codOffAtPin;
  // Not signed in: Cash on Delivery needs a one-time code sign-in (unless the
  // client has switched it on for guests). Shown as a greyed-out option.
  const guestCodOff = guest && !guestCodEnabled;
  const codDisabled = codOffForOrder || guestCodOff;
  // A product whose listing has Cash on Delivery off, and a made-to-order
  // piece, get no line of their own (client, 7 Dec 2026): the option just
  // isn't there. Only when online payment is out too does the customer get a
  // plain "not available" line, so they know why neither way works.
  const codReasons = [
    codOffAtPin && "Cash on Delivery isn't available for this PIN code",
    codOffVendors.length > 0 && `${codOffVendors.join(", ")} ${codOffVendors.length > 1 ? "don't" : "doesn't"} offer Cash on Delivery`,
    // Only when online payment is out too (otherwise the greyed-out option says it).
    guestCodOff && !codOffForOrder && onlineUnavailable && "Cash on Delivery needs you to sign in with a one-time code",
  ].filter(Boolean);
  const codUnavailableReason = !codDisabled
    ? null
    : codReasons.length > 0
      ? codReasons.join(". ") + "."
      : onlineUnavailable
        ? "Cash on Delivery isn't available for this order."
        : null;

  // Card EMI has a minimum order value per bank plan; cardless EMI and Pay
  // Later are checked by Razorpay itself on the next step.
  const emiAvailable =
    !!emiMethods &&
    !onlineUnavailable &&
    (emiMethods.cardless ||
      emiMethods.paylater ||
      (emiMethods.card && (emiMethods.min_amount == null || payNow >= emiMethods.min_amount)));

  // A discount applied after "Pay Online" was already selected can drop the
  // total below Razorpay's minimum - switch back to COD automatically
  // rather than letting the customer hit the payment failure at submit time.
  // Not while the wallet is on: Cash on Delivery would switch it off, so the
  // customer picks that themselves.
  useEffect(() => {
    if (onlineUnavailable && paymentMethod === "razorpay" && !codDisabled && !walletOn) {
      setPaymentChoice("cod");
    }
  }, [onlineUnavailable, paymentMethod, codDisabled, walletOn]);

  // The wallet was switched on with Cash on Delivery picked: the rest is
  // paid online instead (the two don't mix).
  useEffect(() => {
    if (walletOn && paymentChoice === "cod") setPaymentChoice("razorpay");
  }, [walletOn, paymentChoice]);

  // EMI no longer offered (e.g. a discount took the total below the EMI
  // minimum) - fall back to the regular online payment.
  useEffect(() => {
    if (paymentChoice === "emi" && !emiAvailable) setPaymentChoice("razorpay");
  }, [paymentChoice, emiAvailable]);

  // The inverse case - a vendor with COD off is in the cart, but COD is
  // selected. Move to online payment automatically.
  useEffect(() => {
    if (codDisabled && paymentMethod === "cod") {
      setPaymentChoice("razorpay");
    }
  }, [codDisabled, paymentMethod]);

  const productIdsKey = useMemo(() => [...new Set(items.map((i) => i.productId))].sort().join(","), [items]);
  const loadProductCategories = useCallback(async () => {
    const ids = productIdsKey ? productIdsKey.split(",") : [];
    if (!ids.length) return {};
    const { data } = await supabase.from("products").select("id, category_id").in("id", ids);
    // Every id gets an entry (null = not found), so the GST line isn't left waiting.
    const found = new Map((data ?? []).map((p) => [p.id, p.category_id]));
    const map: Record<string, string | null> = Object.fromEntries(ids.map((id) => [id, found.get(id) ?? null]));
    setCategoryByProduct(map);
    return map;
  }, [productIdsKey]);
  // The cart changed: look up the new lines' categories.
  useEffect(() => {
    loadProductCategories();
  }, [loadProductCategories]);

  const validateDiscountCode = async () => {
    if (!discountCode.trim()) {
      toast.error("Please enter a discount code");
      return;
    }

    setIsValidatingDiscount(true);
    try {
      const { data, error } = await supabase
        .from("discounts")
        .select("*")
        .eq("code", discountCode.toUpperCase())
        .eq("is_active", true)
        .single();

      if (error || !data) {
        toast.error("Invalid discount code");
        return;
      }

      // Check expiry
      if (data.expires_at && new Date(data.expires_at) < new Date()) {
        toast.error("This discount code has expired");
        return;
      }

      // Check start date
      if (data.starts_at && new Date(data.starts_at) > new Date()) {
        toast.error("This discount code is not yet active");
        return;
      }

      // Check usage limit
      if (data.max_uses && data.used_count >= data.max_uses) {
        toast.error("This discount code has reached its usage limit");
        return;
      }

      const terms = {
        discount_type: data.discount_type as "percentage" | "fixed_amount",
        discount_value: data.discount_value,
        category_ids: data.category_ids?.length ? data.category_ids : null,
        product_ids: data.product_ids?.length ? data.product_ids : null,
        vendor_id: data.vendor_id,
      };
      // A coupon for some categories / products / a boutique: only the
      // items it covers count, also towards its minimum order.
      let categoryNames: string[] = [];
      let coveredSubtotal = subtotal;
      if (isLimitedCoupon(terms)) {
        const categories = await loadProductCategories();
        if (terms.category_ids) {
          const { data: cats } = await supabase.from("categories").select("name").in("id", terms.category_ids).order("name");
          categoryNames = (cats ?? []).map((c) => c.name);
        }
        const covered = splitCouponDiscount(
          terms,
          couponLines.map((l) => ({ ...l, categoryId: categories[l.productId] ?? null })),
        );
        if (covered.coveredCount === 0) {
          toast.error(
            categoryNames.length
              ? `This coupon is only for ${listNames(categoryNames)}`
              : "This coupon isn't for any item in your cart",
          );
          return;
        }
        coveredSubtotal = covered.coveredSubtotal;
      }

      // Check min order amount
      if (coveredSubtotal < (data.min_order_amount || 0)) {
        toast.error(
          `Minimum order of ${formatINR(data.min_order_amount)}${
            categoryNames.length ? ` on ${listNames(categoryNames)}` : isLimitedCoupon(terms) ? " on the items this coupon is for" : ""
          } required`,
        );
        return;
      }

      setAppliedDiscount({
        id: data.id,
        code: data.code,
        name: data.name,
        ...terms,
        min_order_amount: data.min_order_amount || 0,
        categoryNames,
      });
      setDiscountCode("");
      toast.success(`Discount "${data.name}" applied!`);
    } catch (error) {
      console.error("Error validating discount:", error);
      toast.error("Failed to validate discount code");
    } finally {
      setIsValidatingDiscount(false);
    }
  };

  const removeDiscount = () => {
    setAppliedDiscount(null);
    toast.success("Discount removed");
  };

  const validateForm = () => {
    if (!customerInfo.name.trim()) {
      toast.error("Please enter your name");
      return false;
    }
    if (!customerInfo.email.trim() || !customerInfo.email.includes("@")) {
      toast.error("Please enter a valid email");
      return false;
    }
    if (!customerInfo.phone.trim() || customerInfo.phone.length < 10) {
      toast.error("Please enter a valid phone number");
      return false;
    }
    // Not signed in: the account is found by this mobile number and email,
    // so both must be real, and the Terms box is ticked here.
    if (guest) {
      const problem = guestContactProblem(customerInfo.email, customerInfo.phone);
      if (problem) {
        toast.error(problem);
        document.getElementById(problem.includes("mobile") ? "phone" : "email")?.focus();
        return false;
      }
      if (!guestTerms) {
        const message = CONSENT_REQUIRED_MESSAGE("customer");
        setGuestTermsError(message);
        toast.error(message);
        document.getElementById("consent-terms")?.scrollIntoView({ behavior: "smooth", block: "center" });
        return false;
      }
    }
    if (!addressLine1Ok(shippingAddress.address_line1)) {
      toast.error(ADDRESS_LINE1_LOCKED);
      document.getElementById("address1")?.focus();
      return false;
    }
    if (!shippingAddress.city.trim()) {
      toast.error("Please enter your city");
      return false;
    }
    if (!normalizeState(shippingAddress.state)) {
      toast.error("Please select your state");
      return false;
    }
    if (!shippingAddress.pincode.trim() || shippingAddress.pincode.length !== 6) {
      toast.error("Please enter a valid 6-digit pincode");
      return false;
    }
    return true;
  };

  const sendConfirmationEmail = async (orderIdToConfirm: string) => {
    try {
      const emailResponse = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/send-order-email`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
          },
          body: JSON.stringify({
            orderId: orderIdToConfirm,
            type: "confirmation",
          }),
        }
      );

      if (!emailResponse.ok) {
        console.error("Failed to send confirmation email");
      }
    } catch (emailError) {
      console.error("Email sending error:", emailError);
      // Don't fail the order if email fails
    }
  };

  // Separate from the customer's own confirmation email above - tells the
  // vendor(s) and admin a new order needs confirming. Same "never block
  // order placement on this" handling.
  const sendVendorOrderEmail = async (orderIdToNotify: string) => {
    try {
      const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/send-vendor-order-email`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
        },
        body: JSON.stringify({ orderId: orderIdToNotify }),
      });
      if (!response.ok) console.error("Failed to send vendor order email");
    } catch (emailError) {
      console.error("Vendor order email sending error:", emailError);
    }
  };

  // An online checkout the customer didn't pay for isn't an order: once
  // Razorpay confirms nothing came through, the server cancels it quietly and
  // puts the stock back. The cart is untouched, so they can simply try again.
  const releaseUnpaidCheckout = async (unpaidOrderId: string) => {
    const { data } = await invokeEdgeFunction<{ status: string }>("release-unpaid-orders", { order_id: unpaidOrderId });
    return data?.status ?? null;
  };

  const showPlaced = useCallback(
    (placedOrderId: string) => navigate(`/checkout?placed=${placedOrderId}`, { replace: true }),
    [navigate],
  );
  const dropPlaced = useCallback(() => navigate("/checkout", { replace: true }), [navigate]);
  // An order-placed address with no account, guest session or kept guest
  // order behind it (another device, a closed tab): the checkout instead.
  useEffect(() => {
    if (placedId && !authLoading && !user && !sessionUser && !readGuestPlaced(placedId)) dropPlaced();
  }, [placedId, authLoading, user, sessionUser, dropPlaced]);

  // An online payment still open when the page reloaded - typically a phone
  // reloading the tab while the customer paid in their UPI app. Ask the
  // server how it ended: paid -> the order summary; still with the bank ->
  // keep checking for up to 3 minutes; not paid -> the cart, as it was.
  // A guest's checkout session stays on the device while it pays, so this
  // works for them too (sessionUser).
  useEffect(() => {
    if (!sessionUser || placedId) return;
    const pending = readPendingPayment(sessionUser.id);
    if (!pending) return;
    const guestBuyer = sessionUser.is_anonymous === true;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let tries = 0;
    const check = async () => {
      setPaymentCheck((c) => c ?? "checking");
      const { data: o } = await supabase
        .from("orders")
        .select("payment_status, order_status, customer_email, customer_phone")
        .eq("id", pending.orderId)
        .maybeSingle();
      // Cancelled first: a checkout released as unpaid and paid after that
      // is refunded automatically, never placed.
      const paid = !!o && ["paid", "refunded"].includes(o.payment_status);
      const status = !o
        ? "released"
        : o.order_status === "cancelled"
          ? paid
            ? "refunded"
            : "released"
          : paid
            ? "paid"
            : await releaseUnpaidCheckout(pending.orderId);
      if (cancelled) return;
      if (status === "paid") {
        clearPendingPayment();
        setPaymentCheck(null);
        (pending.buyNow ? clearBuyNow : cart.clearCart)();
        toast.success("Payment successful!");
        if (guestBuyer && o) {
          saveGuestPlaced({ orderId: pending.orderId, email: o.customer_email ?? "", phone: o.customer_phone ?? "" });
        }
        showPlaced(pending.orderId);
        return;
      }
      // Still with the bank, or the check itself failed (no answer is not
      // a "no"): try again.
      const unsure = status === "processing" || status === null;
      if (unsure && ++tries < 36) {
        setPaymentCheck("processing");
        timer = setTimeout(check, 5000);
        return;
      }
      clearPendingPayment();
      setPaymentCheck(null);
      if (unsure) {
        toast.info("Your bank is still confirming the payment. If it goes through, we'll place the order and email you.");
      } else if (status === "refunded") {
        toast.error(LATE_PAYMENT_MESSAGE, { duration: 12000 });
      } else {
        toast.error(PAYMENT_NOT_COMPLETED);
      }
    };
    check();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // Once per signed-in (or guest checkout) visit to checkout.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionUser?.id, placedId]);

  const placeOrder = async () => {
    if (!validateForm()) return;
    if (items.length === 0) {
      toast.error("Your cart is empty");
      return;
    }
    if (hasStockProblem) {
      toast.error(SOLD_OUT_IN_ORDER);
      return;
    }
    if (paymentMethod === "cod" && codQuote.status !== "ready") {
      toast.error(
        codQuote.status === "loading"
          ? "Working out the Cash on Delivery fee - try again in a moment"
          : "Couldn't work out the Cash on Delivery fee for this PIN code. Check it, or pay online.",
      );
      return;
    }

    if (paymentMethod === "cod" && guestCodOff) {
      toast.error("Please sign in with a one-time code to pay by Cash on Delivery, or pay online.");
      return;
    }

    setIsPlacingOrder(true);
    // Signed in: their account. Not signed in: a guest checkout session for
    // this order (made now, or kept from a try a moment ago).
    const buyer = user ? { userId: user.id, error: null } : await checkoutSession();
    if (!buyer.userId) {
      toast.error(buyer.error ?? "Couldn't start the checkout. Please try again.");
      setIsPlacingOrder(false);
      return;
    }
    const buyerId = buyer.userId;
    // After a placed order, the page it opens (and, for a guest, what the
    // account is found by - shown again on the order-placed page).
    const placed = (placedOrderId: string) => {
      if (guest) {
        saveGuestPlaced({ orderId: placedOrderId, email: customerInfo.email.trim(), phone: customerInfo.phone.trim() });
      }
      showPlaced(placedOrderId);
    };
    // The name typed here becomes the account's name if it has none yet, so
    // nobody is asked for it twice (Part 8, 22). Doesn't hold up the order.
    // (A guest's goes on their account when the order is handed over.)
    if (user) {
      void supabase
        .from("profiles")
        .update({ full_name: customerInfo.name.trim() })
        .eq("user_id", user.id)
        .or("full_name.is.null,full_name.eq.")
        .then(({ error }) => error && console.error("Couldn't save the name to the account:", error.message));
    }
    // Set once an online order is saved, so a failure before payment can
    // release it.
    let unpaidOnlineOrderId: string | null = null;
    try {
      // Order id is still generated client-side (not read back after
      // insert) - simplest to keep one insert shape rather than a
      // SELECT-back path that isn't needed for anything else here.
      const newOrderId = uuid();
      // Covered wholly by the wallet: nothing else is charged.
      const orderPaymentMethod = paidByWallet ? "wallet" : paymentMethod;

      if (orderPaymentMethod === "razorpay" && belowOnlineMinimum) {
        toast.error(`Online payment needs at least ${formatINR(MIN_ONLINE_PAYMENT_AMOUNT)} - please choose Cash on Delivery instead`);
        setIsPlacingOrder(false);
        return;
      }
      // Checked before anything is saved: Razorpay refuses an order above the
      // account's ceiling, and the customer would only see a generic error.
      if (orderPaymentMethod === "razorpay" && aboveOnlineMaximum) {
        toast.error(
          `Online payment is limited to ${formatINR(MAX_ONLINE_PAYMENT_AMOUNT)} per order - remove an item and place it as a separate order${codDisabled ? "" : ", or choose Cash on Delivery"}`,
        );
        setIsPlacingOrder(false);
        return;
      }

      // Create the order. payment_status only ever becomes "paid" via
      // verify-razorpay-payment, once a real signature is checked
      // server-side - never set directly by this client-side insert. The
      // amounts sent here are replaced by the database's own, worked out
      // from the items once they're saved (price_order).
      const { error: orderError } = await supabase
        .from("orders")
        .insert({
          id: newOrderId,
          user_id: buyerId,
          customer_name: customerInfo.name,
          customer_email: customerInfo.email,
          customer_phone: customerInfo.phone,
          // State saved in the dropdown's spelling - the GST invoice compares it.
          shipping_address: { ...shippingAddress, state: normalizeState(shippingAddress.state) },
          payment_method: orderPaymentMethod,
          payment_status: "pending",
          order_status: "pending",
          subtotal: subtotal,
          shipping_cost: shippingCost,
          total: total,
          discount_code: appliedDiscount?.code ?? null,
          discount_amount: discountAmount,
          cod_charge: codFee,
          notes: notes || null,
          estimated_delivery_date: deliveryEta,
          // A copy run on a developer's computer: the boutique's email links
          // back here, not to the stage site (orders.site_url, 2 Dec 2026).
          // Never sent by the stage / live websites (production builds).
          ...(import.meta.env.DEV ? { site_url: window.location.origin } : {}),
          // Not signed in: the Terms ticked here, kept on the order (and on
          // the account if it is new), and the offers-by-email choice.
          ...(guest ? { terms_version: LEGAL_UPDATED, marketing_opt_in: guestMarketing } : {}),
        });

      if (orderError) throw orderError;

      // One vendor_orders row per vendor in the cart, so each vendor's own
      // dashboard sees this sale and their payout ledger has a real record
      // to reconcile against. Ids are generated client-side for the same
      // reason as the order id above - nothing here needs to be read back.
      const vendorOrderIdByVendor: Record<string, string> = {};
      const vendorOrderRows = vendorGroups
        .filter((g) => g.vendorId)
        .map((g) => {
          const vendorOrderId = uuid();
          vendorOrderIdByVendor[g.vendorId!] = vendorOrderId;
          const commissionAmount = g.subtotal * (g.commissionRate / 100);
          return {
            id: vendorOrderId,
            order_id: newOrderId,
            vendor_id: g.vendorId!,
            subtotal: g.subtotal,
            shipping_cost: g.shippingCost,
            commission_rate: g.commissionRate,
            commission_amount: commissionAmount,
            net_payable: g.subtotal + g.shippingCost - commissionAmount,
            status: "pending",
          };
        });

      if (vendorOrderRows.length > 0) {
        const { error: vendorOrdersError } = await supabase
          .from("vendor_orders")
          .insert(vendorOrderRows);

        if (vendorOrdersError) throw vendorOrdersError;
      }

      // Snapshotted onto order_items below rather than joined live at
      // return-request time - a vendor changing this after the sale must
      // not retroactively change what the customer is entitled to return,
      // same reasoning price/title/size/color are already snapshotted
      // instead of read live from products.
      const { data: returnabilityRows, error: returnabilityErr } = await supabase
        .from("products")
        .select("id, is_returnable, sku")
        .in("id", [...new Set(items.map((item) => item.productId))]);
      if (returnabilityErr) throw returnabilityErr;
      const productMetaById = new Map((returnabilityRows || []).map((p) => [p.id, p]));

      // SKU is what actually disambiguates two listings that otherwise look
      // identical (same name, size, color, even same photos) - the vendor
      // asked for this explicitly: with several similar products live, there
      // was no way to tell which exact one a given order line refers to.
      // A real variant's own SKU (if the vendor set one) is more specific
      // than the parent product's, so it wins when both exist; a cart item
      // with no matched variant (synthetic "<productId>-default" id, not a
      // real uuid) falls straight back to the product-level SKU.
      const realVariantIds = items.map((item) => item.variantId).filter((id) => UUID_RE.test(id));
      const { data: variantSkuRows } =
        realVariantIds.length > 0
          ? await supabase.from("product_variants").select("id, sku").in("id", realVariantIds)
          : { data: [] as { id: string; sku: string | null }[] };
      const skuByVariantId = new Map((variantSkuRows || []).map((v) => [v.id, v.sku]));

      // Create order items, linked to their vendor and vendor order. Pieces
      // from stock go first: the server counts a made-to-order line against
      // the stock lines of the same size before it.
      const orderItems = stockLinesFirst(items).map((item) => ({
        order_id: newOrderId,
        product_id: item.productId,
        variant_id: item.variantId,
        product_title: item.productName,
        variant_title: item.variantTitle || null,
        size: item.selectedOptions.find((o) => o.name.toLowerCase() === "size")?.value || null,
        color: item.selectedOptions.find((o) => ["color", "colour"].includes(o.name.toLowerCase()))?.value || null,
        sku:
          (UUID_RE.test(item.variantId) ? skuByVariantId.get(item.variantId) : null) ||
          productMetaById.get(item.productId)?.sku ||
          null,
        quantity: item.quantity,
        price: parseFloat(item.price.amount),
        // This line's share of the coupon (0 if the coupon isn't for it).
        discount_amount: coupon?.perLine.get(cartLineKey(item)) ?? 0,
        vendor_id: item.vendorId,
        vendor_order_id: item.vendorId ? vendorOrderIdByVendor[item.vendorId] ?? null : null,
        is_returnable: productMetaById.get(item.productId)?.is_returnable ?? true,
        // A sold-out size made to order, as the cart shows it - the server
        // works out its charge and days again and refuses the order if the
        // stock has moved since (sold_out_made_to_order_trigger).
        sold_out_terms: item.soldOutTerms
          ? { extra: item.soldOutTerms.extra, days: item.soldOutTerms.days, pct: item.soldOutTerms.pct }
          : null,
        // Re-priced from the product by the server; a customised piece
        // isn't returnable (enforce_order_item_customisation).
        customisation: item.customisation
          ? {
              options: item.customisation.options.map((o) => ({ id: o.id })),
              custom_size: item.customisation.custom_size
                ? { measurements: item.customisation.custom_size.measurements }
                : null,
              note: item.customisation.note,
              photo_path: item.customisation.photo_path,
            }
          : null,
      }));

      const { data: savedItems, error: itemsError } = await supabase
        .from("order_items")
        .insert(orderItems)
        .select("product_id, variant_id, quantity, made_to_order");

      if (itemsError) {
        await supabase.rpc("cancel_pending_order", { _order_id: newOrderId });
        throw itemsError;
      }

      // The database has priced the order from the items. If that isn't
      // what this page showed (a price changed since), stop rather than
      // charge a different amount.
      const { data: priced, error: pricedError } = await supabase
        .from("orders")
        .select("total")
        .eq("id", newOrderId)
        .single();
      if (pricedError || Math.abs(Number(priced.total) - total) >= 0.01) {
        await supabase.rpc("cancel_pending_order", { _order_id: newOrderId });
        throw new Error(
          pricedError
            ? "Could not save your order. Please try again."
            : `Your order now comes to ${formatINR(Number(priced.total))} - prices changed. Please check your cart and place the order again.`,
        );
      }

      // Decrement real inventory per line item. Unlike increment_discount_usage
      // below, a failure here must stop the order rather than being logged and
      // ignored - letting checkout continue after a stock call fails would
      // mean charging for something that was never actually reserved.
      // A line made to order (a Made to Order listing, or a sold-out size the
      // boutique makes) takes no stock - the database marked it.
      const stockLines =
        savedItems && savedItems.length === orderItems.length
          ? savedItems
              .filter((row) => !row.made_to_order)
              .map((row) => ({
                productId: row.product_id,
                variantId: row.variant_id,
                quantity: row.quantity,
                productName: items.find((i) => i.productId === row.product_id)?.productName ?? "This piece",
              }))
          : items.filter((item) => !item.soldOutTerms && !productRules[item.productId]?.made_to_order);
      for (const item of stockLines) {
        // Cart items without a real matched variant (product has no
        // variants, or came from a quick-add that never selected one) carry
        // a synthetic id like `${productId}-default` - not a uuid. Only pass
        // through a genuine variant id; adjust_stock treats null as "adjust
        // this product's own aggregate stock_quantity directly".
        const variantId = UUID_RE.test(item.variantId) ? item.variantId : null;

        const { error: stockError } = await supabase.rpc("adjust_stock", {
          _product_id: item.productId,
          _variant_id: variantId,
          _delta: -item.quantity,
          _movement_type: "sale",
          _reason: `Order ${newOrderId}`,
          _reference_order_id: newOrderId,
        } as any);

        if (stockError) {
          // orders has no client-writable UPDATE policy at all (by design -
          // see verify-razorpay-payment), so cancelling goes through the
          // same kind of narrowly-scoped RPC as the stock adjustment itself.
          await supabase.rpc("cancel_pending_order", { _order_id: newOrderId });
          throw new Error(
            stockError.message.includes("Insufficient stock")
              ? stockError.message
              : `${item.productName} is no longer available in the requested quantity.`
          );
        }
      }

      // Create payment record - "paid" is set later by verify-razorpay-payment
      const { error: paymentError } = await supabase
        .from("payments")
        .insert({
          order_id: newOrderId,
          amount: paidByWallet ? walletUse : payNow,
          payment_method: orderPaymentMethod,
          payment_status: "pending",
        });

      if (paymentError) throw paymentError;
      if (orderPaymentMethod === "razorpay") unpaidOnlineOrderId = newOrderId;

      // The wallet's part, taken now - all of it or the order stops (the
      // balance changed since the page loaded, e.g. in another tab). A
      // whole-wallet order is paid by this.
      if (walletUse > 0) {
        const { error: walletError } = await supabase.rpc("apply_wallet_to_order", {
          _order_id: newOrderId,
          _amount: walletUse,
        });
        if (walletError) {
          await supabase.rpc("cancel_pending_order", { _order_id: newOrderId });
          wallet.refresh();
          throw new Error(walletError.message);
        }
      }

      // The Razorpay order, for what's left to pay on the saved order -
      // the server works the amount out and stores the id on the order.
      let razorpay: { razorpayOrderId: string; amount: number; keyId: string } | null = null;
      if (orderPaymentMethod === "razorpay") {
        const { data, error } = await supabase.functions.invoke("create-razorpay-order", {
          body: { orderId: newOrderId },
        });
        if (error || !data?.razorpayOrderId) {
          throw new Error("Could not start online payment. Please try again.");
        }
        razorpay = data;
      }

      // Save this address for next time (skipped if it's an unedited reuse
      // of one already saved) - independent of payment method/outcome,
      // since the shipping details themselves are already locked in.
      // A guest's is saved on their account when the order is handed over.
      if (user) await saveAddressIfNew();

      // Increment discount usage if applied
      if (appliedDiscount) {
        const { error: discountError } = await supabase.rpc("increment_discount_usage", {
          _discount_id: appliedDiscount.id,
        });
        if (discountError) {
          console.error("Error incrementing discount usage:", discountError);
        }
      }

      if (paidByWallet) {
        await sendConfirmationEmail(newOrderId);
        await sendVendorOrderEmail(newOrderId);
        clearCart();
        toast.success("Order placed - paid from your wallet");
        setIsPlacingOrder(false);
        placed(newOrderId);
        return;
      }

      if (paymentMethod === "cod") {
        await sendConfirmationEmail(newOrderId);
        await sendVendorOrderEmail(newOrderId);
        clearCart();
        toast.success("Order placed successfully!");
        setIsPlacingOrder(false);
        placed(newOrderId);
        return;
      }

      // Online payment: the order above is saved as "pending" already, so
      // nothing is lost if the customer abandons the widget. Everything
      // past this point runs asynchronously in Razorpay's callbacks, not
      // in this try block, so isPlacingOrder is reset inside each branch
      // rather than in a finally here.
      savePendingPayment({ orderId: newOrderId, userId: buyerId, buyNow, startedAt: Date.now() });
      await openRazorpayCheckout({
        key: razorpay!.keyId,
        amount: razorpay!.amount,
        currency: "INR",
        order_id: razorpay!.razorpayOrderId,
        name: "AllBoutiqs",
        description: `Order ${orderRef(newOrderId)}`,
        prefill: {
          name: customerInfo.name,
          email: customerInfo.email,
          contact: customerInfo.phone,
        },
        theme: { color: "#ec1f63" },
        ...(paymentChoice === "emi" && emiMethods
          ? {
              config: {
                display: {
                  blocks: {
                    emi: {
                      name: "Pay in EMI",
                      instruments: [
                        ...(emiMethods.card ? [{ method: "emi" }] : []),
                        ...(emiMethods.cardless ? [{ method: "cardless_emi" }] : []),
                        ...(emiMethods.paylater ? [{ method: "paylater" }] : []),
                      ],
                    },
                  },
                  sequence: ["block.emi"],
                  preferences: { show_default_blocks: false },
                },
              },
            }
          : {}),
        handler: async (response) => {
          const { data: verifyData, error: verifyError } = await supabase.functions.invoke(
            "verify-razorpay-payment",
            {
              body: {
                orderId: newOrderId,
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              },
            }
          );

          if (verifyData?.released) {
            // The checkout had already timed out and been released when the
            // payment came through: no order, the payment is refunded
            // automatically, and the cart stays as it was.
            clearPendingPayment();
            toast.error(LATE_PAYMENT_MESSAGE, { duration: 12000 });
            setIsPlacingOrder(false);
            return;
          }
          if (verifyError || !verifyData?.verified) {
            toast.error(
              "Payment could not be verified. If you were charged, contact support with your order reference."
            );
            setIsPlacingOrder(false);
            return;
          }

          clearPendingPayment();
          await sendConfirmationEmail(newOrderId);
          await sendVendorOrderEmail(newOrderId);
          clearCart();
          toast.success("Payment successful!");
          setIsPlacingOrder(false);
          placed(newOrderId);
        },
        modal: {
          ondismiss: async () => {
            const status = await releaseUnpaidCheckout(newOrderId);
            // Still with the bank: keep the note, so a reload checks again.
            if (status !== "processing") clearPendingPayment();
            if (status === "paid") {
              // Razorpay took the payment after all (the window closed first).
              await sendConfirmationEmail(newOrderId);
              await sendVendorOrderEmail(newOrderId);
              clearCart();
              toast.success("Payment successful!");
              placed(newOrderId);
            } else if (status === "processing") {
              toast.info("Your payment is still being confirmed by your bank. We'll place the order as soon as it goes through.");
            } else if (status === "refunded") {
              toast.error(LATE_PAYMENT_MESSAGE, { duration: 12000 });
            } else {
              toast.error(PAYMENT_NOT_COMPLETED);
            }
            setIsPlacingOrder(false);
          },
        },
      });
    } catch (error: any) {
      console.error("Error placing order:", error);
      // The payment window never opened - don't leave the saved order behind.
      if (unpaidOnlineOrderId) {
        clearPendingPayment();
        await releaseUnpaidCheckout(unpaidOnlineOrderId);
      }
      toast.error(error.message || "Failed to place order");
      setIsPlacingOrder(false);
    }
  };

  // A guest's order-placed page: the order is read while the guest session
  // still owns it, then handed to their account and the session ends. After
  // a refresh it is shown from what this tab kept (guestPlaced).
  const guestPlaced = user ? null : readGuestPlaced(placedId);
  if (placedId && (user || sessionUser || guestPlaced)) {
    return (
      <CheckoutShell step={2}>
        <OrderPlacedSummary
          orderId={placedId}
          onMissing={dropPlaced}
          guest={guestPlaced}
          onLoaded={user ? undefined : handOverGuestOrder}
        />
      </CheckoutShell>
    );
  }

  if (authLoading) {
    return (
      <CheckoutShell step={1}>
        <div className="flex justify-center py-40">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      </CheckoutShell>
    );
  }

  if (items.length === 0) {
    return (
      <CheckoutShell step={0}>
        <div className="store-container py-20 text-center md:py-28">
          <span className="mx-auto flex h-20 w-20 items-center justify-center rounded-full border border-gold/40 bg-ivory">
            <ShoppingBag className="h-8 w-8 text-gold" strokeWidth={1.5} />
          </span>
          <h1 className="mt-8 font-serif text-4xl">Your cart is empty</h1>
          <p className="mx-auto mt-3 max-w-sm text-muted-foreground">
            Add a few pieces to your cart to check out.
          </p>
          <Link
            to="/category/all"
            className="mt-8 inline-flex h-12 items-center bg-primary px-10 text-[11px] font-medium uppercase tracking-[0.22em] text-primary-foreground hover:bg-maroon-deep"
          >
            Start shopping
          </Link>
        </div>
      </CheckoutShell>
    );
  }

  const itemCount = items.reduce((n, item) => n + item.quantity, 0);
  const placeOrderLabel = isPlacingOrder
    ? paymentMethod === "razorpay" && !paidByWallet
      ? "Processing payment…"
      : "Placing order…"
    : paidByWallet
      ? "Place order · paid from wallet"
      : paymentMethod === "razorpay"
        ? `Pay ${formatINR(payNow)}`
        : `Place order · ${formatINR(payNow)}`;
  // Locked until the delivery address line 1 is long enough for the courier
  // (client, 16 Nov 2026).
  const addressLine1Locked = !addressLine1Ok(shippingAddress.address_line1);

  return (
    <CheckoutShell
      step={1}
      bottomBar={
        // Phones: total + place order, always in reach
        <div className="store-container flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
          {addressLine1Locked && <p className="w-full text-xs text-destructive">{ADDRESS_LINE1_LOCKED} (Delivery address)</p>}
          {hasStockProblem && <p className="w-full text-xs text-destructive">{SOLD_OUT_IN_ORDER}</p>}
          <CheckoutTermsNote compact className="w-full" />
          <div className="min-w-0 flex-1">
            <p className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">{walletUse > 0 ? "To pay" : "Total"}</p>
            <p className="font-serif text-xl leading-tight">{formatINR(payNow)}</p>
          </div>
          <button
            type="button"
            onClick={placeOrder}
            disabled={isPlacingOrder || paymentCheck !== null || addressLine1Locked || hasStockProblem}
            className="flex h-12 shrink-0 items-center gap-2 bg-primary px-6 text-[11px] font-medium uppercase tracking-[0.2em] text-primary-foreground disabled:cursor-not-allowed disabled:opacity-70"
          >
            {isPlacingOrder && <Loader2 className="h-4 w-4 animate-spin" />}
            {isPlacingOrder ? "Please wait…" : paymentMethod === "razorpay" && !paidByWallet ? "Pay now" : "Place order"}
          </button>
        </div>
      }
    >
      <div className="store-container pb-16 pt-8 md:pt-12 lg:pb-20">
        {paymentCheck && (
          <div role="status" className="mb-8 flex items-start gap-3 border border-gold/40 bg-ivory p-4 text-sm">
            <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-gold" />
            <p>
              {paymentCheck === "checking"
                ? "Checking your last payment..."
                : "Your bank is still confirming your last payment. This page will update by itself - please don't pay again."}
            </p>
          </div>
        )}
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_420px] lg:gap-16 xl:gap-20">
          {/* Left Column - Forms */}
          <div className="min-w-0 space-y-12">
            {/* Customer Information */}
            <CheckoutSection number={1} title="Contact">
              {guest && (
                <div id="checkout-sign-in" className="mb-6 border border-border bg-ivory p-4 text-sm md:p-5">
                  {showSignIn ? (
                    <>
                      <InlineSignInForm />
                      <button
                        type="button"
                        className="mt-3 h-11 w-full border border-foreground/20 text-[11px] font-medium uppercase tracking-[0.2em] hover:border-foreground"
                        onClick={() => setShowSignIn(false)}
                      >
                        Continue without signing in
                      </button>
                    </>
                  ) : (
                    <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 leading-relaxed">
                      <LogIn className="h-4 w-4 text-gold" strokeWidth={1.5} />
                      Have an account?
                      <button
                        type="button"
                        className="font-medium text-primary underline underline-offset-4"
                        onClick={() => setShowSignIn(true)}
                      >
                        Sign in
                      </button>
                      <span className="text-muted-foreground">
                        for your saved addresses and wallet. Or just fill in your details below.
                      </span>
                    </p>
                  )}
                </div>
              )}
              <div className="space-y-5">
                <Field label="Full name" htmlFor="name" required>
                  <Input
                    id="name"
                    placeholder="Enter your full name"
                    autoComplete="name"
                    className={fieldClass}
                    value={customerInfo.name}
                    onChange={(e) =>
                      setCustomerInfo((prev) => ({ ...prev, name: e.target.value }))
                    }
                  />
                </Field>
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field label="Email" htmlFor="email" required>
                    <Input
                      id="email"
                      type="email"
                      placeholder="your@email.com"
                      autoComplete="email"
                      className={fieldClass}
                      value={customerInfo.email}
                      onChange={(e) =>
                        setCustomerInfo((prev) => ({ ...prev, email: e.target.value }))
                      }
                    />
                  </Field>
                  <Field label="Phone number" htmlFor="phone" required>
                    <Input
                      id="phone"
                      type="tel"
                      placeholder="10-digit mobile number"
                      autoComplete="tel"
                      className={fieldClass}
                      value={customerInfo.phone}
                      onChange={(e) =>
                        setCustomerInfo((prev) => ({ ...prev, phone: e.target.value }))
                      }
                    />
                  </Field>
                </div>
                {guest && (
                  <div className="space-y-4 border-t border-border pt-5">
                    <p className="text-sm leading-relaxed text-muted-foreground">
                      No sign-in needed. Your order goes to the AllBoutiqs account with this mobile number (or
                      this email), and we make one for you if there isn't one. To see your orders later, sign in
                      with this mobile number and a one-time code.
                    </p>
                    <ConsentFields
                      kind="customer"
                      accepted={guestTerms}
                      onAccepted={(v) => {
                        setGuestTerms(v);
                        if (v) setGuestTermsError(null);
                      }}
                      marketing={guestMarketing}
                      onMarketing={setGuestMarketing}
                      error={guestTermsError}
                    />
                  </div>
                )}
              </div>
            </CheckoutSection>

            {/* Shipping Address */}
            <CheckoutSection number={2} title="Delivery address">
              {/* Saved Addresses */}
              {savedAddresses.length > 0 && (
                <RadioGroup value={selectedAddressId} onValueChange={handleAddressPick} className="mb-8 grid gap-3 sm:grid-cols-2">
                  {savedAddresses.map((address) => (
                    <Label
                      key={address.id}
                      htmlFor={`addr-${address.id}`}
                      className={cn(
                        "flex cursor-pointer items-start gap-3 border p-4 font-normal transition-colors",
                        selectedAddressId === address.id ? "border-foreground bg-ivory" : "border-border hover:border-foreground/40",
                      )}
                    >
                      <RadioGroupItem value={address.id} id={`addr-${address.id}`} className="mt-0.5" />
                      <div className="min-w-0 text-sm">
                        <p className="font-medium">
                          {address.full_name}
                          {address.label && (
                            <span className="ml-2 border border-border px-1.5 py-0.5 text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                              {address.label}
                            </span>
                          )}
                        </p>
                        <p className="mt-1 leading-relaxed text-muted-foreground">
                          {address.address_line_1}, {address.city}, {address.state} - {address.pincode}
                        </p>
                      </div>
                    </Label>
                  ))}
                  <Label
                    htmlFor="addr-new"
                    className={cn(
                      "flex cursor-pointer items-center gap-3 border border-dashed p-4 font-normal transition-colors",
                      selectedAddressId === "new" ? "border-foreground bg-ivory" : "border-foreground/25 hover:border-foreground/50",
                    )}
                  >
                    <RadioGroupItem value="new" id="addr-new" />
                    <span className="inline-flex items-center gap-2 text-sm font-medium">
                      <MapPin className="h-4 w-4 text-gold" /> Deliver to a new address
                    </span>
                  </Label>
                </RadioGroup>
              )}

              <div className="space-y-5">
                <Field label="Address line 1" htmlFor="address1" required>
                  <AddressLine1Input
                    id="address1"
                    placeholder="House/Flat number, Street name"
                    autoComplete="address-line1"
                    className={fieldClass}
                    value={shippingAddress.address_line1}
                    onChange={(v) =>
                      setShippingAddress((prev) => ({
                        ...prev,
                        address_line1: v,
                      }))
                    }
                  />
                </Field>
                <Field label="Address line 2" htmlFor="address2">
                  <Input
                    id="address2"
                    placeholder="Landmark, Area (Optional)"
                    autoComplete="address-line2"
                    className={fieldClass}
                    value={shippingAddress.address_line2}
                    onChange={(e) =>
                      setShippingAddress((prev) => ({
                        ...prev,
                        address_line2: e.target.value,
                      }))
                    }
                  />
                </Field>
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field label="Pincode" htmlFor="pincode" required>
                    <Input
                      id="pincode"
                      placeholder="6-digit pincode"
                      inputMode="numeric"
                      autoComplete="postal-code"
                      maxLength={6}
                      className={fieldClass}
                      value={shippingAddress.pincode}
                      onChange={(e) =>
                        setShippingAddress((prev) => ({
                          ...prev,
                          pincode: e.target.value.replace(/\D/g, ""),
                        }))
                      }
                    />
                  </Field>
                  <Field label="Country" htmlFor="country">
                    <Input
                      id="country"
                      className={fieldClass}
                      value={shippingAddress.country}
                      disabled
                    />
                  </Field>
                </div>
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field label="City" htmlFor="city" required>
                    <Input
                      id="city"
                      placeholder="City"
                      autoComplete="address-level2"
                      className={fieldClass}
                      value={shippingAddress.city}
                      onChange={(e) =>
                        setShippingAddress((prev) => ({ ...prev, city: e.target.value }))
                      }
                    />
                  </Field>
                  <Field label="State" htmlFor="state" required>
                    <StateSelect
                      id="state"
                      className={fieldClass}
                      value={shippingAddress.state}
                      onChange={(state) => setShippingAddress((prev) => ({ ...prev, state }))}
                    />
                  </Field>
                </div>
              </div>
            </CheckoutSection>

            {/* Payment Method */}
            <CheckoutSection number={3} title="Payment">
              {(wallet.balance ?? 0) > 0 && (
                <label
                  htmlFor="pay-from-wallet"
                  className={cn(
                    "mb-3 flex cursor-pointer items-center gap-4 border p-4 transition-colors md:p-5",
                    payFromWallet ? "border-foreground bg-ivory" : "border-border hover:border-foreground/40",
                  )}
                >
                  <Checkbox
                    id="pay-from-wallet"
                    checked={payFromWallet}
                    onCheckedChange={(checked) => setPayFromWallet(checked === true)}
                  />
                  <Wallet className="h-5 w-5 shrink-0 text-gold" strokeWidth={1.5} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">
                      Use my wallet balance · {formatINR(wallet.balance ?? 0)} available
                    </span>
                    <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
                      {!payFromWallet
                        ? "Your refund balance can pay for part of this order or all of it."
                        : paidByWallet
                          ? `Your wallet covers this whole order - ${formatINR(walletUse)} will be taken from it.`
                          : `${formatINR(walletUse)} from your wallet - pay the remaining ${formatINR(payNow)} online.`}
                    </span>
                  </span>
                </label>
              )}
              {/* Every valid way to pay stays on screen, wallet or not (user,
                  24 Nov 2026). While the wallet pays the whole order none is
                  picked; picking one pays the order that way instead and
                  keeps the balance. Cash on Delivery never mixes with the
                  wallet, so picking it switches the wallet off. */}
              {paidByWallet && (
                <p className="mb-3 text-sm text-muted-foreground">
                  Or pay another way - pick one below and your wallet balance stays for later.
                </p>
              )}
              <RadioGroup
                value={paidByWallet ? "" : paymentChoice}
                onValueChange={(value) => {
                  const choice = value as "cod" | "razorpay" | "emi";
                  if (paidByWallet || choice === "cod") setPayFromWallet(false);
                  setPaymentChoice(choice);
                }}
                className="space-y-3"
              >
                {!codDisabled && (
                  <PaymentOption
                    value="cod"
                    selected={!paidByWallet && paymentChoice === "cod"}
                    icon={Banknote}
                    title="Cash on Delivery"
                    text={
                      (walletOn && !paidByWallet ? "Pays the whole order - your wallet isn't used with Cash on Delivery · " : "") +
                      (codQuote.status === "ready"
                        ? `Pay when your order arrives · COD fee ${formatINR(codQuote.amount)}${
                            codQuote.pct != null ? ` (${codQuote.pct}% + GST)` : ""
                          }`
                        : codQuote.status === "loading"
                          ? "Pay when your order arrives · working out the COD fee..."
                          : codQuote.status === "error"
                            ? "Pay when your order arrives · couldn't work out the COD fee - check the PIN code"
                            : "Pay when your order arrives · the COD fee shows once you enter your PIN code")
                    }
                  />
                )}
                {guestCodOff && !codOffForOrder && !onlineUnavailable && (
                  <PaymentOption
                    value="cod"
                    selected={false}
                    disabled
                    icon={Banknote}
                    title="Cash on Delivery"
                    text="Sign in with a one-time code to pay by Cash on Delivery."
                    extra={
                      <button
                        type="button"
                        className="shrink-0 text-xs font-medium text-primary underline underline-offset-4"
                        onClick={(e) => {
                          e.preventDefault();
                          setShowSignIn(true);
                          document.getElementById("checkout-sign-in")?.scrollIntoView({ behavior: "smooth", block: "center" });
                        }}
                      >
                        Sign in
                      </button>
                    }
                  />
                )}
                {codUnavailableReason && (
                  <p className={cn("text-sm", onlineUnavailable ? "text-destructive" : "text-muted-foreground")}>
                    {codUnavailableReason}{" "}
                    {belowOnlineMinimum
                      ? `This order is also below the ${formatINR(MIN_ONLINE_PAYMENT_AMOUNT)} minimum for online payment - add another item to check out.`
                      : aboveOnlineMaximum
                        ? `This order is also above the ${formatINR(MAX_ONLINE_PAYMENT_AMOUNT)} limit for one online payment - remove an item and place it as a separate order.`
                        : "Please pay online."}
                  </p>
                )}
                {aboveOnlineMaximum && !codDisabled && (
                  <p className="text-sm text-muted-foreground">
                    Online payment is limited to {formatINR(MAX_ONLINE_PAYMENT_AMOUNT)} per order. Pay by Cash on Delivery, or split the cart into smaller orders.
                  </p>
                )}
                <PaymentOption
                  value="razorpay"
                  selected={!paidByWallet && paymentChoice === "razorpay"}
                  disabled={onlineUnavailable}
                  icon={CreditCard}
                  title="Pay online"
                  text={
                    onlineUnavailable
                      ? `${onlineUnavailableText}${codDisabled ? "" : " - use Cash on Delivery"}`
                      : "Card, UPI or netbanking — pick your method at checkout"
                  }
                  extra={
                    !onlineUnavailable && (
                      <span className="hidden gap-1.5 sm:flex">
                        {["UPI", "Cards", "Netbanking"].map((m) => (
                          <span key={m} className="border border-border bg-background px-2 py-0.5 text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                            {m}
                          </span>
                        ))}
                      </span>
                    )
                  }
                />
                {emiAvailable && (
                  <PaymentOption
                    value="emi"
                    selected={!paidByWallet && paymentChoice === "emi"}
                    icon={CalendarClock}
                    title="Pay in EMI"
                    text={`${[
                      emiMethods?.card && "Credit/debit card EMI",
                      emiMethods?.cardless && "cardless EMI",
                      emiMethods?.paylater && "Pay Later",
                    ]
                      .filter(Boolean)
                      .join(", ")} - choose your plan and tenure on the next step`}
                  />
                )}
              </RadioGroup>
            </CheckoutSection>

            {/* Order Notes */}
            <CheckoutSection number={4} title="Order notes" hint="Optional">
              <Textarea
                placeholder="Any special instructions for your order..."
                className="rounded-none border-foreground/20 bg-background focus-visible:border-foreground focus-visible:ring-0 focus-visible:ring-offset-0"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
              />
            </CheckoutSection>
          </div>

          {/* Right Column - Order Summary */}
          <aside className="min-w-0">
            <div className="border border-border bg-ivory lg:sticky lg:top-6">
              <div className="flex items-baseline justify-between border-b border-border px-6 py-5">
                <h2 className="font-serif text-2xl">Order summary</h2>
                <span className="text-xs uppercase tracking-[0.16em] text-muted-foreground">
                  {itemCount} {itemCount === 1 ? "piece" : "pieces"}
                </span>
              </div>

              <div className="space-y-6 p-6">
                {buyNow && cart.items.length > 0 && (
                  <p className="border border-gold/40 bg-background px-3 py-2 text-xs text-muted-foreground">
                    Buying only this item - the {cart.items.length} other {cart.items.length === 1 ? "item" : "items"} in your
                    cart {cart.items.length === 1 ? "stays" : "stay"} saved for later.
                  </p>
                )}
                {/* Cart Items */}
                <ul className="no-scrollbar max-h-80 space-y-5 overflow-y-auto">
                  {items.map((item) => (
                    <li key={cartLineKey(item)} className="flex gap-4">
                      <div className="relative h-24 w-[72px] shrink-0 overflow-hidden bg-background">
                        <SmartImage
                          src={item.productImage}
                          alt={item.productName}
                          width={160}
                          className="h-full w-full object-cover"
                          fallback={<BrandPlaceholder className="[&_img]:h-5" />}
                        />
                        <span className="absolute right-1 top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-foreground px-1 text-[10px] text-background">
                          {item.quantity}
                        </span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <Link to={`/product/${item.productId}`} className="line-clamp-2 text-sm hover:text-primary">
                          {item.productName}
                        </Link>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {item.variantTitle && item.variantTitle !== "Default" ? `${item.variantTitle} · ` : ""}Qty: {item.quantity}
                        </p>
                        {item.soldOutTerms && (
                          <MadeToOrderLineNote
                            terms={item.soldOutTerms}
                            // The same piece's line from stock, when part of it is in stock.
                            fromStock={items
                              .filter((i) => !i.soldOutTerms && groupKeyOf(i) === groupKeyOf(item))
                              .reduce((s, i) => s + i.quantity, 0)}
                            madeToOrder={item.quantity}
                            className="my-1.5"
                          />
                        )}
                        {(() => {
                          const problem = stockProblem(item);
                          return problem ? (
                            <p className="my-1.5 text-xs font-medium text-destructive" role="alert">
                              {cartStockProblemText(item, problem)}{" "}
                              <button
                                type="button"
                                className="underline underline-offset-2"
                                onClick={() => cart.removeItem(cartLineKey(item))}
                              >
                                Remove
                              </button>
                            </p>
                          ) : null;
                        })()}
                        {item.customisation && (
                          <CustomisationDetails customisation={item.customisation} className="my-1.5" />
                        )}
                        {productRules[item.productId] && (
                          <CheckoutLineRules
                            className="mt-1"
                            rules={{
                              madeToOrder: productRules[item.productId].made_to_order,
                              soldOutMadeToOrder: !!item.soldOutTerms,
                              shipsBy: shipsByForLine[shipsByKey(item)],
                              // A customised piece isn't returnable (only if it arrives damaged or wrong).
                              returnable:
                                productRules[item.productId].is_returnable &&
                                !item.customisation &&
                                (!item.vendorId || vendorInfo[item.vendorId]?.returns_enabled !== false),
                              returnHours,
                              codAvailable:
                                productRules[item.productId].cod_available &&
                                (!item.vendorId || vendorInfo[item.vendorId]?.cod_enabled !== false),
                            }}
                          />
                        )}
                        <p className="mt-1 text-sm font-medium">
                          {formatINR(parseFloat(item.price.amount) * item.quantity)}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>

                {/* Discount Code Section */}
                <div className="border-t border-border pt-6">
                  <p className="mb-3 flex items-center gap-2 text-[12px] font-medium uppercase tracking-[0.2em]">
                    <Tag className="h-3.5 w-3.5 text-gold" />
                    Coupon code
                  </p>

                  {appliedDiscount ? (
                    <div className="border border-primary/25 bg-background p-3">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-medium text-primary">{appliedDiscount.code}</span>
                          <span className="bg-primary/10 px-2 py-0.5 text-[10px] uppercase tracking-[0.14em] text-primary">
                            {appliedDiscount.discount_type === "percentage"
                              ? `${appliedDiscount.discount_value}% off`
                              : `${formatINR(appliedDiscount.discount_value)} off`}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={removeDiscount}
                          className="p-1 text-muted-foreground hover:text-destructive"
                          aria-label="Remove coupon"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                      {coupon && coupon.coveredCount === 0 ? (
                        <p className="mt-1.5 text-xs text-destructive">
                          {appliedDiscount.categoryNames.length
                            ? `Only for ${listNames(appliedDiscount.categoryNames)} - none in your order now.`
                            : "Not for any item in your order now."}
                        </p>
                      ) : (
                        <p className="mt-1.5 text-xs text-primary/80">
                          You're saving {formatINR(discountAmount)} on this order!
                          {appliedDiscount.categoryNames.length > 0
                            ? ` (on ${listNames(appliedDiscount.categoryNames)} only)`
                            : coupon && coupon.coveredCount < items.length
                              ? ` (on ${coupon.coveredCount} of ${items.length} items)`
                              : ""}
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="flex h-12 border border-foreground/20 bg-background focus-within:border-foreground">
                      <input
                        aria-label="Coupon code"
                        placeholder="Enter code"
                        value={discountCode}
                        onChange={(e) => setDiscountCode(e.target.value.toUpperCase())}
                        onKeyDown={(e) => e.key === "Enter" && validateDiscountCode()}
                        className="min-w-0 flex-1 bg-transparent px-4 text-sm uppercase tracking-[0.1em] outline-none placeholder:normal-case placeholder:tracking-normal placeholder:text-muted-foreground"
                      />
                      <button
                        type="button"
                        onClick={validateDiscountCode}
                        disabled={isValidatingDiscount || !discountCode.trim()}
                        className="px-5 text-[11px] font-medium uppercase tracking-[0.2em] text-primary disabled:text-muted-foreground"
                      >
                        {isValidatingDiscount ? <Loader2 className="h-4 w-4 animate-spin" /> : "Apply"}
                      </button>
                    </div>
                  )}
                </div>

                {/* Price Breakdown */}
                <dl className="space-y-2.5 border-t border-border pt-6 text-sm">
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">Product value</dt>
                    <dd>{gstReady ? formatINR(productValue) : "…"}</dd>
                  </div>
                  {customisationValue > 0 && (
                    <div className="flex justify-between">
                      <dt className="text-muted-foreground">Customisation charge (excl. GST)</dt>
                      <dd>{gstReady ? formatINR(customisationValue) : "…"}</dd>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">GST</dt>
                    <dd>{gstReady ? formatINR(gstAmount) : "…"}</dd>
                  </div>
                  {/* Free delivery is one line, not one per boutique. */}
                  {vendorGroups.every((g) => g.shippingCost === 0) ? (
                    <div className="flex justify-between gap-4">
                      <dt className="text-muted-foreground">Delivery</dt>
                      <dd className="shrink-0">
                        <FreeDeliveryBadge />
                      </dd>
                    </div>
                  ) : vendorGroups.map((group) => (
                    <div className="flex justify-between gap-4" key={group.vendorId ?? "platform"}>
                      <dt className="text-muted-foreground">
                        Shipping{group.vendorName ? ` — ${group.vendorName}` : ""}
                      </dt>
                      <dd className="shrink-0">
                        {group.shippingCost === 0 ? (
                          <FreeDeliveryBadge />
                        ) : (
                          `${formatINR(group.shippingCost)}`
                        )}
                      </dd>
                    </div>
                  ))}
                  {codFee > 0 && (
                    <div className="flex justify-between gap-4">
                      <dt className="text-muted-foreground">
                        {codFeeLabel}
                        {codQuote.gst > 0 && (
                          <span className="block text-xs">
                            {formatINR(codQuote.fee)} + {formatINR(codQuote.gst)} GST
                          </span>
                        )}
                      </dt>
                      <dd className="shrink-0">{formatINR(codFee)}</dd>
                    </div>
                  )}
                  {appliedDiscount && (
                    <div className="flex justify-between text-primary">
                      <dt>Coupon ({appliedDiscount.code})</dt>
                      <dd>-{formatINR(discountAmount)}</dd>
                    </div>
                  )}
                </dl>

                <div className="flex items-baseline justify-between border-t border-foreground/80 pt-5">
                  <span className="text-[12px] font-medium uppercase tracking-[0.2em]">Total</span>
                  <span className="font-serif text-3xl">{formatINR(total)}</span>
                </div>
                <p className="-mt-4 text-right text-xs text-muted-foreground">Inclusive of all taxes</p>
                {walletUse > 0 && (
                  <dl className="space-y-2.5 text-sm">
                    <div className="flex justify-between text-primary">
                      <dt>Paid from your wallet</dt>
                      <dd>-{formatINR(walletUse)}</dd>
                    </div>
                    <div className="flex justify-between font-medium">
                      <dt>To pay</dt>
                      <dd>{formatINR(payNow)}</dd>
                    </div>
                  </dl>
                )}

                {deliveryEta && (
                  <p className="flex items-center gap-2 border border-emerald-700/20 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800">
                    <Truck className="h-4 w-4 shrink-0" />
                    Estimated delivery by {deliveryDateLabel(deliveryEta)}
                  </p>
                )}

                {guest && (
                  // The account and every order update go by these two, and
                  // a typo can't be put right later without support.
                  <div className="border border-gold/40 bg-background p-4 text-sm">
                    <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-muted-foreground">
                      Please check your details
                    </p>
                    <p className="mt-2 break-all text-base font-medium">
                      {customerInfo.phone.trim() || <span className="text-destructive">Mobile number missing</span>}
                    </p>
                    <p className="break-all text-base font-medium">
                      {customerInfo.email.trim() || <span className="text-destructive">Email missing</span>}
                    </p>
                    <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                      Your order updates come here, and you sign in with this mobile number to see your orders.
                    </p>
                  </div>
                )}
                <CheckoutTermsNote />
                <button
                  type="button"
                  onClick={placeOrder}
                  disabled={isPlacingOrder || paymentCheck !== null || addressLine1Locked || hasStockProblem}
                  className="flex h-14 w-full items-center justify-center gap-2 bg-primary text-[12px] font-medium uppercase tracking-[0.22em] text-primary-foreground transition-colors hover:bg-maroon-deep disabled:cursor-not-allowed disabled:opacity-70"
                >
                  {isPlacingOrder && <Loader2 className="h-4 w-4 animate-spin" />}
                  {placeOrderLabel}
                </button>
                {addressLine1Locked && <p className="text-center text-xs text-destructive">{ADDRESS_LINE1_LOCKED} (Delivery address)</p>}
                {hasStockProblem && <p className="text-center text-xs text-destructive">{SOLD_OUT_IN_ORDER}</p>}

                {vendorGroups.length === 1 && vendorGroups[0].shippingCost > 0 && (() => {
                  const info = vendorGroups[0].vendorId ? vendorInfo[vendorGroups[0].vendorId] : null;
                  const threshold = info ? info.free_shipping_threshold : PLATFORM_SHIPPING.threshold;
                  if (threshold === null) return null;
                  return (
                    <p className="text-center text-xs text-muted-foreground">
                      Add {formatINR(threshold - vendorGroups[0].subtotal)} more for Free Delivery
                    </p>
                  );
                })()}

                <ul className="grid grid-cols-3 gap-2 border-t border-border pt-5 text-center text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                  <li className="flex flex-col items-center gap-1.5">
                    <Lock className="h-4 w-4 text-gold" strokeWidth={1.5} />
                    Secure payment
                  </li>
                  <li className="flex flex-col items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4 text-gold" strokeWidth={1.5} />
                    Verified boutiques
                  </li>
                  <li className="flex flex-col items-center gap-1.5">
                    <Package className="h-4 w-4 text-gold" strokeWidth={1.5} />
                    Quality-checked
                  </li>
                </ul>
              </div>
            </div>
          </aside>
        </div>
      </div>

    </CheckoutShell>
  );
}

const fieldClass =
  "h-12 rounded-none border-foreground/20 bg-background focus:ring-0 focus:ring-offset-0 focus-visible:border-foreground focus-visible:ring-0 focus-visible:ring-offset-0";

function CheckoutSection({ number, title, hint, children }: { number: number; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section>
      <div className="mb-6 flex items-center gap-4 border-b border-border pb-4">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-gold/50 font-serif text-sm text-gold">
          {number}
        </span>
        <h2 className="font-serif text-2xl md:text-[1.75rem]">{title}</h2>
        {hint && <span className="ml-auto text-xs uppercase tracking-[0.16em] text-muted-foreground">{hint}</span>}
      </div>
      {children}
    </section>
  );
}

function Field({ label, htmlFor, required, children }: { label: string; htmlFor: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={htmlFor} className="text-[11px] font-medium uppercase tracking-[0.18em] text-muted-foreground">
        {label}
        {required && <span className="text-primary"> *</span>}
      </Label>
      {children}
    </div>
  );
}

function PaymentOption({
  value,
  selected,
  disabled,
  icon: Icon,
  title,
  text,
  extra,
}: {
  value: string;
  selected: boolean;
  disabled?: boolean;
  icon: LucideIcon;
  title: string;
  text: string;
  extra?: React.ReactNode;
}) {
  return (
    <Label
      htmlFor={value}
      className={cn(
        "flex items-center gap-4 border p-4 font-normal transition-colors md:p-5",
        disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer",
        selected ? "border-foreground bg-ivory" : "border-border hover:border-foreground/40",
      )}
    >
      <RadioGroupItem value={value} id={value} disabled={disabled} />
      <Icon className="h-5 w-5 shrink-0 text-gold" strokeWidth={1.5} />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{title}</span>
        <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{text}</span>
      </span>
      {extra}
    </Label>
  );
}
