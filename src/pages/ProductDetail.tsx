import { useState, useEffect, useMemo, useRef } from "react";
import { useParams, Link, useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { GrievanceOfficerNote } from "@/components/legal/GrievanceOfficerNote";
import {
  ArrowRight,
  Banknote,
  ChevronRight,
  Clock,
  Globe2,
  Minus,
  Plus,
  RotateCcw,
  Scissors,
  ShieldCheck,
  Star,
  Truck,
} from "lucide-react";
import { COMPANY } from "@/lib/company";
import { LEGAL_PATHS } from "@/lib/legal";
import { useCustomerShipping } from "@/hooks/useCustomerShipping";
import { supabase } from "@/integrations/supabase/client";
import { useCartStore, type CartItem } from "@/stores/cartStore";
import { useBuyNowStore } from "@/stores/buyNowStore";
import { pixelAddToCart, pixelViewContent } from "@/lib/metaPixel";
import { useUiStore } from "@/stores/uiStore";
import { toast } from "sonner";
import {
  Product,
  ProductVariant,
  mapDbVariant,
  variantImages,
} from "@/hooks/useProducts";
import { shopperVideo } from "@/lib/productMedia";
import { openingVariant, useStoreBoutiques } from "@/hooks/useStorefront";
import { ProductMediaGallery } from "@/components/ProductMediaGallery";
import { OptionPicker } from "@/components/storefront/product/OptionPicker";
import { sortSizes } from "@/components/storefront/listing/useListing";
import { WishlistButton } from "@/components/WishlistButton";
import { ProductReviews } from "@/components/ProductReviews";
import { SizeGuideModal } from "@/components/SizeGuideModal";
import { SizeRecommender } from "@/components/SizeRecommender";
import { RelatedProducts } from "@/components/RelatedProducts";
import { CompleteTheLook } from "@/components/CompleteTheLook";
import { RecentlyViewedProducts } from "@/components/RecentlyViewedProducts";
import { useRecentlyViewed } from "@/hooks/useRecentlyViewed";
import { SocialShareButtons } from "@/components/SocialShareButtons";
import { StockNotificationButton } from "@/components/StockNotificationButton";
import { VirtualTryOn } from "@/components/VirtualTryOn";
import {
  AI_SIZE_FINDER_ENABLED,
  COMPLETE_THE_LOOK_ENABLED,
  VIRTUAL_TRY_ON_ENABLED,
} from "@/lib/aiFeatures";
import { DeliveryEstimate } from "@/components/DeliveryEstimate";
import { daysUntil, useShipsBy } from "@/hooks/useShipsBy";
import {
  MADE_TO_ORDER_MAX_QUANTITY,
  readSoldOutSetup,
  soldOutChargeLabel,
  soldOutTermsFor,
  takesSoldOutOrders,
} from "@/lib/soldOutMadeToOrder";
import {
  groupKeyOf,
  groupLines,
  groupQuantity,
  replaceGroupLines,
} from "@/lib/cartSplit";
import { VerifiedBoutiqueBadge } from "@/components/VerifiedBoutiqueBadge";
import { GoogleRatingBadge } from "@/components/storefront/GoogleRating";
import { FoundingBoutiqueBadge } from "@/components/FoundingBoutiqueBadge";
import {
  ProductCustomiser,
  buildCustomisation,
  emptyCustomiser,
  type CustomiserState,
} from "@/components/ProductCustomiser";
import {
  CUSTOMISATION_ENABLED,
  customisationPrice,
  customisationSummary,
  inr,
  readSetup,
} from "@/lib/customisation";
import { useAuth } from "@/hooks/useAuth";
import { useStaffRole } from "@/hooks/useStaffRole";
import {
  returnWindowAdjective,
  returnWindowSpan,
  useReturnWindowHours,
} from "@/hooks/useReturnWindowHours";
import { isStaffProductView } from "@/lib/staffMode";
import { discountPercent, formatINR } from "@/lib/format";
import { WhatsAppIcon } from "@/components/BrandIcons";
import { cn } from "@/lib/utils";
import { FreeDeliveryBadge } from "@/components/storefront/FreeDeliveryBadge";
import { colourCodes } from "@/lib/colors";
import { uuid } from "@/lib/uuid";
import { GoogleReviews } from "@/components/storefront/home/GoogleReviews";

export default function ProductDetail() {
  const { handle } = useParams<{ handle: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const [product, setProduct] = useState<Product | null>(null);
  const [category, setCategory] = useState<{
    name: string;
    slug: string;
  } | null>(null);
  const [vendorInfo, setVendorInfo] = useState<{
    name: string;
    slug: string;
    is_trusted: boolean;
    is_verified: boolean;
    is_founding: boolean;
    return_window_days: number;
    returns_enabled: boolean;
    cod_enabled: boolean;
    address: Record<string, string> | null;
    contact_email: string | null;
    gst_number: string | null;
    shipping_flat_rate: number;
    free_shipping_threshold: number | null;
    default_prep_days?: number | null;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const { shippingCharged } = useCustomerShipping();
  const [quantity, setQuantity] = useState(1);
  const [selectedSize, setSelectedSize] = useState<string | null>(null);
  const [selectedColor, setSelectedColor] = useState<string | null>(null);
  // Required choices the customer left out when adding to cart (shown together).
  const [missingChoices, setMissingChoices] = useState<("size" | "color")[]>(
    [],
  );
  const [customiser, setCustomiser] =
    useState<CustomiserState>(emptyCustomiser);
  const { user } = useAuth();
  // Admins and boutiques see the product on its own, to look at only.
  const { role, loading: roleLoading } = useStaffRole();
  const viewOnly = isStaffProductView(role);
  // One return window for every boutique, set by AllBoutiqs (24 hours by default).
  const windowHours = useReturnWindowHours();

  const replaceCartItems = useCartStore((state) => state.replaceItems);
  const setBuyNowItems = useBuyNowStore((state) => state.setItems);
  const { trackProductView } = useRecentlyViewed();
  const setBagOpen = useUiStore((s) => s.setBagOpen);
  const { data: boutiques = [] } = useStoreBoutiques();

  // Star rating next to the title (the full reviews are further down).
  const { data: ratingSummary } = useQuery({
    queryKey: ["product-rating", handle],
    enabled: !!handle,
    queryFn: async () => {
      const { data } = await supabase
        .from("product_reviews")
        .select("rating")
        .eq("product_id", handle!);
      const rows = data || [];
      return {
        count: rows.length,
        avg: rows.length
          ? rows.reduce((sum, r) => sum + r.rating, 0) / rows.length
          : 0,
      };
    },
  });

  // Phones: a Chat + Buy Now bar whenever the main buttons are off screen,
  // from the first screen on.
  const actionsRef = useRef<HTMLDivElement>(null);
  const [showStickyBar, setShowStickyBar] = useState(false);
  useEffect(() => {
    const el = actionsRef.current;
    if (!el) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const { top, bottom } = el.getBoundingClientRect();
      setShowStickyBar(bottom < 0 || top > window.innerHeight);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(frame);
    };
  }, [loading, product?.id]);

  // Track product view - with the name/photo/price, which a guest's
  // on-device "recently viewed" list has no other way to show. Not when an
  // admin or boutique opens the product to look at it (view only), and not
  // before we know who's looking - the role reads as a shopper while it
  // loads (client corrections, 15 Nov 2026, 2.7 b).
  useEffect(() => {
    if (roleLoading || viewOnly) return;
    if (product && product.id === handle) {
      trackProductView(product.id, {
        id: product.id,
        name: product.name,
        price: product.price,
        compare_at_price: product.compare_at_price,
        images: product.images,
      });
    }
  }, [product, handle, trackProductView, roleLoading, viewOnly]);

  // Meta Pixel ViewContent, once per product opened - shoppers only, on the
  // same rule as "recently viewed" above.
  const pixelViewSent = useRef<string | null>(null);
  useEffect(() => {
    if (loading || roleLoading || viewOnly || !product || product.id !== handle)
      return;
    if (pixelViewSent.current === product.id) return;
    pixelViewSent.current = product.id;
    pixelViewContent({
      id: product.id,
      name: product.name,
      price: product.price,
    });
  }, [loading, roleLoading, viewOnly, product, handle]);

  useEffect(() => {
    async function loadProduct() {
      if (!handle) return;
      setLoading(true);
      try {
        const { data, error } = await supabase
          .from("products")
          .select("*, product_variants(*)")
          .eq("id", handle)
          // Variants in the order they were added, as the cards get them
          // (storefront_cards), so the page opens on the variant whose
          // price the card showed.
          .order("created_at", { referencedTable: "product_variants" })
          .order("id", { referencedTable: "product_variants" })
          .single();

        if (error) throw error;

        const typedProduct: Product = {
          ...data,
          images: (data.images as string[]) || [],
          variants: (data.product_variants || []).map(mapDbVariant),
          specifications:
            (data.specifications as unknown as Product["specifications"]) || [],
        };

        setProduct(typedProduct);

        // Fetch category if exists
        if (data.category_id) {
          const { data: catData } = await supabase
            .from("categories")
            .select("name, slug")
            .eq("id", data.category_id)
            .single();

          if (catData) {
            setCategory(catData);
          }
        }

        // Fetch the selling vendor. Not its phone: a boutique's phone is
        // never shown to customers (testing checklist, Nov 2026).
        if ((data as any).vendor_id) {
          const { data: vData } = await supabase
            .from("vendors")
            .select(
              "name, slug, is_trusted, is_verified, is_founding, return_window_days, returns_enabled, cod_enabled, address, contact_email, gst_number, shipping_flat_rate, free_shipping_threshold, default_prep_days",
            )
            .eq("id", (data as any).vendor_id)
            .maybeSingle();
          if (vData) setVendorInfo(vData as any);
        } else {
          setVendorInfo(null);
        }
      } catch (error) {
        console.error("Failed to fetch product:", error);
      } finally {
        setLoading(false);
      }
    }
    loadProduct();
  }, [handle]);

  // Extract available sizes and colors from variants
  const { availableSizes, availableColors, selectedVariant } = useMemo(() => {
    if (!product || !product.variants) {
      return { availableSizes: [], availableColors: [], selectedVariant: null };
    }

    const sizes = new Set<string>();
    const colors = new Set<string>();

    // Handle variants as either an array of ProductVariant or a plain object with sizes/colors arrays
    if (Array.isArray(product.variants)) {
      product.variants.forEach((variant) => {
        if (variant.options?.size) sizes.add(variant.options.size);
        if (variant.options?.Size) sizes.add(variant.options.Size);
        if (variant.options?.color) colors.add(variant.options.color);
        if (variant.options?.Color) colors.add(variant.options.Color);
      });
    } else {
      // Handle plain object format: { sizes: string[], colors: string[] }
      const variantObj = product.variants as unknown as {
        sizes?: string[];
        colors?: string[];
      };
      if (variantObj.sizes) variantObj.sizes.forEach((s) => sizes.add(s));
      if (variantObj.colors) variantObj.colors.forEach((c) => colors.add(c));
    }

    // Find matching variant based on selection
    let matchedVariant: ProductVariant | null = null;
    if ((selectedSize || selectedColor) && Array.isArray(product.variants)) {
      matchedVariant =
        product.variants.find((v) => {
          const variantSize = v.options?.size || v.options?.Size;
          const variantColor = v.options?.color || v.options?.Color;

          const sizeMatch = !selectedSize || variantSize === selectedSize;
          const colorMatch = !selectedColor || variantColor === selectedColor;

          return sizeMatch && colorMatch;
        }) || null;
    }

    return {
      availableSizes: Array.from(sizes),
      availableColors: Array.from(colors),
      selectedVariant: matchedVariant,
    };
  }, [product, selectedSize, selectedColor]);

  // One size and one color are always chosen: on opening a product, the
  // first variant in stock, else the first (openingVariant, the same rule
  // the cards price by); changing one keeps the pair a real variant
  // (another color in that size, or another size in that color).
  const variantList = Array.isArray(product?.variants)
    ? (product!.variants as ProductVariant[])
    : [];
  const sizeOf = (v: ProductVariant) =>
    v.options?.size || v.options?.Size || null;
  const colorOf = (v: ProductVariant) =>
    v.options?.color || v.options?.Color || null;
  useEffect(() => {
    if (!product) return;
    setMissingChoices([]);
    const pick = openingVariant(variantList);
    if (pick) {
      setSelectedSize(sizeOf(pick));
      setSelectedColor(colorOf(pick));
    } else {
      const obj = product.variants as unknown as {
        sizes?: string[];
        colors?: string[];
      } | null;
      setSelectedSize(obj?.sizes?.[0] ?? null);
      setSelectedColor(obj?.colors?.[0] ?? null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product?.id]);

  const chooseSize = (size: string) => {
    setSelectedSize(size);
    setMissingChoices((m) => m.filter((x) => x !== "size"));
    if (
      variantList.length &&
      selectedColor &&
      !variantList.some(
        (v) => sizeOf(v) === size && colorOf(v) === selectedColor,
      )
    ) {
      const alt =
        variantList.find((v) => sizeOf(v) === size && (v.stock ?? 0) > 0) ??
        variantList.find((v) => sizeOf(v) === size);
      setSelectedColor(alt ? colorOf(alt) : null);
    }
  };
  const chooseColor = (color: string) => {
    setSelectedColor(color);
    setMissingChoices((m) => m.filter((x) => x !== "color"));
    if (
      variantList.length &&
      selectedSize &&
      !variantList.some(
        (v) => colorOf(v) === color && sizeOf(v) === selectedSize,
      )
    ) {
      const alt =
        variantList.find((v) => colorOf(v) === color && (v.stock ?? 0) > 0) ??
        variantList.find((v) => colorOf(v) === color);
      setSelectedSize(alt ? sizeOf(alt) : null);
    }
  };

  // Get current price and stock based on variant selection
  const currentPrice = selectedVariant?.price || product?.price || 0;
  // (Off while customisation is hidden - nothing to customise, no panel.)
  const customisationSetup = useMemo(
    () => readSetup(CUSTOMISATION_ENABLED ? (product as any) : null),
    [product],
  );
  const customised = buildCustomisation(
    customisationSetup,
    customiser,
    currentPrice,
  );
  const customisationExtra =
    "choice" in customised ? customisationPrice(customised.choice) : 0;
  // A customisation is chosen: its extra making days count in the delivery date.
  const isCustomised = "choice" in customised && !!customised.choice;
  const currentStock = selectedVariant?.stock ?? product?.stock_quantity ?? 0;
  // The chosen colour / size's own SKU (client, 8 Dec 2026: a colour with
  // its own SKU shows it when picked) - the same SKU the order line gets.
  const productCode =
    selectedVariant?.sku || product?.sku || product?.id.slice(0, 8) || "";
  // "When a size sells out" (Ready to Ship): sold-out sizes made to order,
  // or left off the page - src/lib/soldOutMadeToOrder.ts.
  const soldOutSetup = readSoldOutSetup(product);
  // A Made to Order listing has no stock: it's made after every order.
  const listingMadeToOrder = !!product?.made_to_order;
  // The boutique makes this piece to order once its stock runs out.
  const makesToOrder =
    !!product && !listingMadeToOrder && takesSoldOutOrders(soldOutSetup);
  const stockLeft = Math.max(0, currentStock);
  // This size has none left, but the boutique makes it to order.
  const sizeMadeToOrder = makesToOrder && currentStock <= 0;
  // Pieces above the stock are made to order (client, 2 Dec 2026): 2 in
  // stock and 5 wanted = 2 at the normal price + 3 with the made-to-order
  // charge and days (lib/cartSplit.ts).
  const madeToOrderQty = makesToOrder ? Math.max(0, quantity - stockLeft) : 0;
  const fromStockQty = quantity - madeToOrderQty;
  const madeToOrderTerms = makesToOrder
    ? soldOutTermsFor(soldOutSetup, currentPrice)
    : null;
  const soldOutTerms = madeToOrderQty > 0 ? madeToOrderTerms : null;
  const madeToOrderExtra = soldOutTerms?.extra ?? 0;
  // "Estimated N days" = the days to the day it ships (making + courier to
  // our centre + quality check, + a chosen customisation's days). Client,
  // 8 Dec 2026: on the product page the words "Made to order" go and the
  // days stay, with the word "Estimated". Nothing until the date is known.
  // The Delivery date box shows only "Delivery by" (client, 9 Dec 2026).
  const { data: shipsByDate } = useShipsBy(product?.vendor_id, product?.id, {
    enabled: listingMadeToOrder || madeToOrderQty > 0,
    soldOutMadeToOrder: madeToOrderQty > 0,
    customised: isCustomised,
  });
  const shipsInDays = shipsByDate ? Math.max(daysUntil(shipsByDate), 0) : null;
  const estimatedDays =
    shipsInDays != null ? `Estimated ${shipsInDays} days` : null;
  // Stock limits the quantity of a piece that ships from stock; when the
  // boutique makes it to order, up to 10 more are made (a Made to Order
  // listing: 10).
  const maxQuantity = listingMadeToOrder
    ? MADE_TO_ORDER_MAX_QUANTITY
    : makesToOrder
      ? stockLeft + MADE_TO_ORDER_MAX_QUANTITY
      : currentStock;
  // Another size / colour with fewer pieces: the quantity can't stay above them.
  useEffect(() => {
    if (maxQuantity > 0) setQuantity((q) => Math.min(q, maxQuantity));
  }, [maxQuantity]);
  // Same rule OrderHistory applies after purchase: the product's own flag
  // AND the vendor's store-wide returns switch must both allow it.
  const isRefundable =
    (product?.is_returnable ?? true) && vendorInfo?.returns_enabled !== false;
  // Same rule checkout applies: the product and its boutique must both allow COD.
  const codAvailable =
    (product?.cod_available ?? true) && vendorInfo?.cod_enabled !== false;
  // A variant with its own photos (every size of a colour shares them)
  // replaces the shared gallery while selected; otherwise the product's own
  // photos show.
  const colourImages = (colour: string | null) =>
    colour
      ? variantImages(
          variantList.find(
            (v) => colorOf(v) === colour && variantImages(v).length,
          ),
        )
      : [];
  const ownImages = variantImages(selectedVariant);
  const variantGallery = ownImages.length
    ? ownImages
    : colourImages(selectedColor);
  const galleryImages = variantGallery.length
    ? variantGallery
    : product?.images || [];

  // Shared by both "Add to Cart" and "Buy Now" - the validation and the
  // item that ends up in the cart must be identical either way, since Shop
  // Now still goes through the same cart/checkout flow (add, then jump
  // straight to /checkout) rather than a separate order path.
  // The chosen size / colour / quantity as cart lines - the pieces from stock
  // and, above the stock, the made-to-order ones (lib/cartSplit.ts) - or null
  // (with the reason shown) when something still has to be picked.
  // stockLine: the piece as from stock, for joining what's already in the cart.
  const buildSelectedLines = (): {
    stockLine: CartItem;
    lines: CartItem[];
  } | null => {
    if (!product) {
      toast.error("Product not available");
      return null;
    }
    // Size and color are required wherever the product has them - every
    // missing one is flagged at once, not one prompt at a time.
    const missing: ("size" | "color")[] = [
      ...(availableSizes.length > 0 && !selectedSize
        ? (["size"] as const)
        : []),
      ...(availableColors.length > 0 && !selectedColor
        ? (["color"] as const)
        : []),
    ];
    if (missing.length === 0 && variantList.length > 0 && !selectedVariant) {
      // The chosen pair isn't a variant of this product.
      missing.push(
        ...(availableSizes.length ? (["size"] as const) : []),
        ...(availableColors.length ? (["color"] as const) : []),
      );
    }
    if (missing.length > 0) {
      setMissingChoices(missing);
      toast.error(
        missing.length === 2
          ? "Please select a size and a colour"
          : missing[0] === "size"
            ? "Please select a size"
            : "Please select a colour",
      );
      document
        .getElementById(`choose-${missing[0]}`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
      return null;
    }

    if ("error" in customised) {
      toast.error(customised.error);
      return null;
    }
    const customisation = customised.choice;

    const variantId =
      selectedVariant?.id ||
      `${product.id}-${selectedSize || "default"}-${selectedColor || "default"}`;
    const variantTitle =
      [selectedSize, selectedColor].filter(Boolean).join(" / ") || "Default";
    const selectedOptions = [];
    if (selectedSize)
      selectedOptions.push({ name: "Size", value: selectedSize });
    if (selectedColor)
      selectedOptions.push({ name: "Colour", value: selectedColor });

    const stockLine: CartItem = {
      productId: product.id,
      productName: product.name,
      // The chosen colour's own photo, when it has one.
      productImage: galleryImages[0] || product.images[0] || null,
      vendorId: product.vendor_id ?? null,
      variantId,
      variantTitle,
      price: {
        amount: (
          currentPrice + (customisation ? customisationPrice(customisation) : 0)
        ).toString(),
        currencyCode: "INR",
      },
      quantity,
      selectedOptions,
      sku: selectedVariant?.sku || product.sku || null,
      // A customised piece is its own cart line, priced with its customisation.
      ...(customisation
        ? { lineId: uuid(), customisation, basePrice: currentPrice.toString() }
        : {}),
    };
    // Above the stock: a made-to-order line with its extra charge and days
    // (the server checks them again when the order is placed).
    return { stockLine, lines: groupLines(stockLine, quantity, splitOptions) };
  };
  const splitOptions = {
    available: stockLeft,
    terms: madeToOrderTerms,
    listingMadeToOrder,
  };

  // Joins what's already in the cart for this size, never above the stock
  // (or the stock + 10 made to order): the most that can be ordered.
  // Returns how many were added and how many of the piece are now made to order.
  const addSelectedToCart = (): {
    added: number;
    madeToOrder: number;
  } | null => {
    const built = buildSelectedLines();
    if (!built) return null;
    const key = groupKeyOf(built.stockLine);
    const cartItems = useCartStore.getState().items;
    const inCart = groupQuantity(cartItems, key);
    const total = Math.min(inCart + quantity, maxQuantity);
    if (total <= inCart) {
      toast.error(
        `Your cart already has ${inCart} of this${selectedSize ? ` in size ${selectedSize}` : ""} - that's the most you can order.`,
        {
          position: "top-center",
          action: { label: "View cart", onClick: () => setBagOpen(true) },
        },
      );
      return null;
    }
    const lines = groupLines(built.stockLine, total, splitOptions);
    replaceCartItems(replaceGroupLines(cartItems, key, lines));
    pixelAddToCart(built.lines);
    if (built.stockLine.customisation) setCustomiser(emptyCustomiser);
    return {
      added: total - inCart,
      madeToOrder: lines.find((l) => l.soldOutTerms)?.quantity ?? 0,
    };
  };

  const handleAddToCart = () => {
    if (!product) return;
    const result = addSelectedToCart();
    if (!result) return;

    const details = [product.name];
    if (selectedSize) details.push(`Size: ${selectedSize}`);
    if (selectedColor) details.push(`Colour: ${selectedColor}`);
    if ("choice" in customised && customised.choice)
      details.push(`Customised: ${customisationSummary(customised.choice)}`);
    if (result.madeToOrder > 0)
      details.push(`${result.madeToOrder} make to order`);
    details.push(`Qty: ${result.added}`);

    toast.success(
      result.added < quantity
        ? `Added ${result.added} to cart - the most you can order`
        : "Added to cart",
      {
        description: details.join(" • "),
        position: "top-center",
        action: { label: "View cart", onClick: () => setBagOpen(true) },
      },
    );
  };

  // Straight to checkout, no stop at the cart page/drawer - same item the
  // regular Add to Cart would add, just skips the "review your cart" step
  // for a customer who already knows they want it now.
  const handleBuyNow = () => {
    const built = buildSelectedLines();
    if (!built) return;
    // Only this item goes to checkout; the cart is left as it is (Part 8, 18).
    setBuyNowItems(built.lines);
    navigate("/checkout?buy=now");
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background">
        {!viewOnly && <Header />}
        <main className="store-container pb-20 pt-6 md:pt-10">
          <Skeleton className="mb-8 h-3 w-56 rounded-none" />
          <div className="grid gap-5 md:gap-8 lg:grid-cols-[minmax(0,1.12fr)_minmax(0,0.88fr)] lg:gap-14 xl:gap-20">
            <div className="flex gap-4">
              <div className="hidden w-[76px] flex-col gap-3 lg:flex">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton
                    key={i}
                    className="aspect-[3/4] w-full rounded-none"
                  />
                ))}
              </div>
              <Skeleton className="aspect-[3/4] flex-1 rounded-none max-lg:max-h-[max(300px,calc(100svh-390px))]" />
            </div>
            <div className="space-y-5">
              <Skeleton className="h-3 w-32 rounded-none" />
              <Skeleton className="h-10 w-4/5 rounded-none" />
              <Skeleton className="h-7 w-32 rounded-none" />
              <Skeleton className="h-px w-full rounded-none" />
              <div className="flex gap-2.5">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Skeleton key={i} className="h-11 w-14 rounded-none" />
                ))}
              </div>
              <Skeleton className="h-12 w-full rounded-none" />
              <Skeleton className="h-12 w-full rounded-none" />
            </div>
          </div>
        </main>
        {!viewOnly && <Footer />}
      </div>
    );
  }

  if (!product) {
    return (
      <div className="min-h-screen bg-background">
        {!viewOnly && <Header />}
        <main className="store-container py-28 text-center">
          <p className="eyebrow text-gold">AllBoutiqs</p>
          <h1 className="mt-3 font-serif text-4xl md:text-5xl">
            This piece isn't available
          </h1>
          <p className="mx-auto mt-3 max-w-md text-muted-foreground">
            It may have sold out or been taken down by the boutique.
            {!viewOnly && " There's plenty more to discover."}
          </p>
          {!viewOnly && (
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Link
                to="/category/all"
                className="inline-flex h-12 items-center bg-primary px-8 text-[11px] font-medium uppercase tracking-[0.22em] text-primary-foreground hover:bg-primary/90"
              >
                Shop all
              </Link>
              <Link
                to="/"
                className="inline-flex h-12 items-center border border-foreground px-8 text-[11px] font-medium uppercase tracking-[0.22em] hover:bg-foreground hover:text-background"
              >
                Back to home
              </Link>
            </div>
          )}
        </main>
        {!viewOnly && <Footer />}
      </div>
    );
  }

  // MRP is shown whenever it's above the price being charged right now.
  const mrp =
    product.compare_at_price && product.compare_at_price > currentPrice
      ? product.compare_at_price
      : null;
  const off = discountPercent(currentPrice, product.compare_at_price);
  const soldOut = currentStock <= 0 && !listingMadeToOrder && !sizeMadeToOrder;
  const madeToOrder = listingMadeToOrder;
  const piecePrice = currentPrice + madeToOrderExtra;
  const boutique = product.vendor_id
    ? boutiques.find((b) => b.id === product.vendor_id)
    : undefined;

  // Sizes/colours with nothing in stock (for the chosen colour, where there is
  // one) - shown crossed out but still selectable for "notify me".
  // Nothing is unavailable on a piece made to order (a Made to Order
  // listing, or sold-out sizes made to order).
  const unavailableSizes = new Set<string>();
  const unavailableColors = new Set<string>();
  if (
    variantList.length > 0 &&
    !listingMadeToOrder &&
    !takesSoldOutOrders(soldOutSetup)
  ) {
    for (const s of availableSizes) {
      const pool = variantList.filter((v) => sizeOf(v) === s);
      const inColour = selectedColor
        ? pool.filter((v) => colorOf(v) === selectedColor)
        : [];
      if (!(inColour.length ? inColour : pool).some((v) => (v.stock ?? 0) > 0))
        unavailableSizes.add(s);
    }
    for (const c of availableColors) {
      if (!variantList.some((v) => colorOf(v) === c && (v.stock ?? 0) > 0))
        unavailableColors.add(c);
    }
  }
  // "Hide that size": sold-out sizes are left off (the chosen one stays, shown
  // sold out). When every size is sold out they all show, sold out.
  const sizeOptions =
    soldOutSetup.action === "hide" &&
    unavailableSizes.size < availableSizes.length
      ? availableSizes.filter(
          (s) => !unavailableSizes.has(s) || s === selectedSize,
        )
      : availableSizes;

  const vendorAddress = vendorInfo?.address?.address_line1
    ? `${vendorInfo.address.address_line1}${vendorInfo.address.address_line2 ? `, ${vendorInfo.address.address_line2}` : ""}, ${vendorInfo.address.city}, ${vendorInfo.address.state} - ${vendorInfo.address.pincode}, ${vendorInfo.address.country || "India"}`
    : null;

  const shippingTitle =
    !shippingCharged || vendorInfo?.free_shipping_threshold != null
      ? "Free Delivery"
      : "Shipping";
  // This piece alone ships free: delivery is free site-wide, or it's above
  // the boutique's free-delivery amount.
  const freeDelivery =
    !shippingCharged ||
    (vendorInfo?.free_shipping_threshold != null &&
      currentPrice >= Number(vendorInfo.free_shipping_threshold));
  const shippingText = !shippingCharged
    ? "On all orders"
    : vendorInfo?.free_shipping_threshold != null
      ? `On orders above ${formatINR(vendorInfo.free_shipping_threshold)}`
      : vendorInfo?.shipping_flat_rate
        ? `${formatINR(vendorInfo.shipping_flat_rate)} flat rate`
        : "Calculated at checkout";

  // The return line follows the product's Returnable switch; the country of
  // origin is the product's own field (client corrections, 15 Nov 2026, 2.4
  // points 3-4). Cash on Delivery shows only when it's on (client, 16 Dec
  // 2026 point 4): no "Cash on Delivery - Not available" box. A size made to
  // order is online only, which its own note above already says.
  const returnsTitle = isRefundable
    ? `${returnWindowAdjective(windowHours)} returns`
    : "Not returnable";
  const returnsText = isRefundable
    ? `Return within ${returnWindowSpan(windowHours)} of delivery`
    : `Damaged, defective or wrong item: report within ${returnWindowSpan(windowHours)} of delivery`;
  // The returns line links to the Return & Refund Policy (client
  // corrections, point 5).
  const services: {
    icon: typeof Truck;
    title: string;
    text: string;
    link?: { to: string; label: string };
  }[] = [
    { icon: Truck, title: shippingTitle, text: shippingText },
    {
      icon: RotateCcw,
      title: returnsTitle,
      text: returnsText,
      link: { to: LEGAL_PATHS.returns, label: "Return & Refund Policy" },
    },
    ...(codAvailable && !sizeMadeToOrder
      ? [
          {
            icon: Banknote,
            title: "Cash on Delivery available",
            text: "+ COD fee 3% + GST",
          },
        ]
      : []),
    {
      icon: Globe2,
      title: "Country of origin",
      text: product.country_of_origin || "India",
    },
    {
      icon: ShieldCheck,
      title: "Quality-checked",
      text: "Checked by AllBoutiqs before it ships",
    },
  ];

  // The boutique's name links to its store - not for staff, who see this page
  // to look at only (no links into the store).
  const boutiqueLink = (className: string, children: React.ReactNode) =>
    viewOnly || !vendorInfo ? (
      <span className={className}>{children}</span>
    ) : (
      <Link to={`/store/${vendorInfo.slug}`} className={className}>
        {children}
      </Link>
    );

  // Help from AllBoutiqs, never the boutique directly (Part 8, 47): WhatsApp
  // with the piece's name and link already written. Green, below Buy Now and
  // half and half with Add to Cart; "Chat" in the phone bar (client, 30 Dec 2026).
  const stylistLink = {
    href: `${COMPANY.whatsappUrl}?text=${encodeURIComponent(
      `Hi AllBoutiqs, I'd like help with this piece: ${product.name} - ${window.location.origin}/product/${product.id}`,
    )}`,
    target: "_blank",
    rel: "noopener noreferrer",
  };
  const whatsappGreen =
    "flex h-12 items-center justify-center bg-[#27A75B] text-[11px] font-semibold uppercase leading-tight text-white transition-colors hover:bg-[#1F8F4C]";

  return (
    <div className="min-h-screen bg-background">
      {!viewOnly && <Header />}

      <main>
        <div className="store-container pb-14 md:pb-20 md:pt-8">
          {/* Breadcrumb (not on phones: the first screen is the piece) */}
          {!viewOnly && (
            <nav
              aria-label="Breadcrumb"
              className="mb-8 hidden min-w-0 items-center gap-1.5 text-xs text-muted-foreground md:flex"
            >
              <Link to="/" className="shrink-0 hover:text-foreground">
                Home
              </Link>
              <ChevronRight className="h-3 w-3 shrink-0" />
              {category ? (
                <>
                  <Link
                    to={`/category/${category.slug}`}
                    className="shrink-0 hover:text-foreground"
                  >
                    {category.name}
                  </Link>
                  <ChevronRight className="h-3 w-3 shrink-0" />
                </>
              ) : null}
              <span className="truncate text-foreground">{product.name}</span>
            </nav>
          )}

          <div className="grid gap-5 md:gap-8 lg:grid-cols-[minmax(0,1.12fr)_minmax(0,0.88fr)] lg:gap-14 xl:gap-20">
            {/* Product media: optional approved video + image album */}
            <ProductMediaGallery
              images={galleryImages}
              productName={product.name}
              video={shopperVideo(product)}
            />

            {/* Product Info */}
            <div className="min-w-0 lg:max-w-[560px]">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                {vendorInfo ? (
                  boutiqueLink(
                    "eyebrow text-gold transition-colors hover:text-primary",
                    vendorInfo.name,
                  )
                ) : (
                  <span className="eyebrow text-gold">AllBoutiqs</span>
                )}
                {vendorInfo?.is_verified && <VerifiedBoutiqueBadge size="sm" />}
                {vendorInfo?.is_founding && <FoundingBoutiqueBadge size="sm" />}
                {vendorInfo?.is_trusted && (
                  <span className="inline-flex items-center gap-1 border border-gold/40 px-2 py-0.5 text-[10px] uppercase tracking-[0.15em]">
                    <ShieldCheck className="h-3 w-3 text-gold" /> Trusted
                    Partner
                  </span>
                )}
              </div>

              <h1 className="mt-3 font-serif text-2xl leading-[1.15] tracking-tight sm:text-[2rem] md:text-[2.6rem]">
                {product.name}
              </h1>

              {!!ratingSummary?.count && (
                <a
                  href="#reviews"
                  className="mt-3 inline-flex items-center gap-2 text-sm hover:text-primary"
                >
                  <span className="flex gap-0.5">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Star
                        key={n}
                        className={cn(
                          "h-3.5 w-3.5",
                          n <= Math.round(ratingSummary.avg)
                            ? "fill-gold text-gold"
                            : "text-foreground/20",
                        )}
                      />
                    ))}
                  </span>
                  {ratingSummary.avg.toFixed(1)}
                  <span className="text-muted-foreground underline-offset-4 hover:underline">
                    ({ratingSummary.count} review
                    {ratingSummary.count === 1 ? "" : "s"})
                  </span>
                </a>
              )}

              {/* Price */}
              <div className="mt-5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="text-2xl font-medium tracking-tight">
                  {formatINR(currentPrice)}
                </span>
                {mrp && (
                  <span className="text-base text-muted-foreground line-through">
                    {formatINR(mrp)}
                  </span>
                )}
                {off && (
                  <span className="text-sm font-medium text-primary">
                    {off}% off
                  </span>
                )}
              </div>
              {sizeMadeToOrder && soldOutTerms && madeToOrderExtra > 0 && (
                <p className="mt-1 text-sm text-muted-foreground">
                  + {inr(madeToOrderExtra)} Make to order charge
                  {soldOutTerms.pct ? ` (${soldOutTerms.pct}%)` : ""} ={" "}
                  <strong className="text-foreground">{inr(piecePrice)}</strong>
                </p>
              )}
              {customisationExtra > 0 && (
                <p className="mt-1 text-sm text-muted-foreground">
                  + {inr(customisationExtra)} customisation
                  {customisationSetup.customisation_pct
                    ? ` (${customisationSetup.customisation_pct}%)`
                    : ""}{" "}
                  ={" "}
                  <strong className="text-foreground">
                    {inr(piecePrice + customisationExtra)}
                  </strong>
                </p>
              )}
              {/* "EMI available" under the price (client corrections Part 2, A4.1). */}
              <p className="mt-1 text-xs text-muted-foreground">
                Inclusive of all taxes · EMI available
              </p>
              {freeDelivery && <FreeDeliveryBadge className="mt-2" />}

              {(madeToOrder ||
                sizeMadeToOrder ||
                soldOut ||
                currentStock <= 5) && (
                <div className="mt-4 flex flex-wrap gap-2">
                  {(madeToOrder || sizeMadeToOrder) && estimatedDays && (
                    <span className="inline-flex items-center gap-1.5 border border-gold/40 bg-ivory px-3 py-1.5 text-[11px] uppercase tracking-[0.16em]">
                      <Clock className="h-3.5 w-3.5 text-gold" />{" "}
                      {estimatedDays}
                    </span>
                  )}
                  {soldOut && (
                    <span className="inline-flex items-center bg-foreground px-3 py-1.5 text-[11px] uppercase tracking-[0.16em] text-background">
                      Out of Stock
                    </span>
                  )}
                  {!soldOut &&
                    !madeToOrder &&
                    !sizeMadeToOrder &&
                    currentStock <= 5 && (
                      <span className="inline-flex items-center border border-primary/30 px-3 py-1.5 text-[11px] uppercase tracking-[0.16em] text-primary">
                        Only {currentStock} left
                      </span>
                    )}
                </div>
              )}

              <div className="my-7 h-px bg-border" />

              <div className="space-y-7">
                <OptionPicker
                  id="choose-color"
                  label="Colour"
                  type="color"
                  options={availableColors}
                  swatches={colourCodes(
                    Array.isArray(product.variants) ? product.variants : [],
                  )}
                  thumbnails={Object.fromEntries(
                    availableColors
                      .map((c) => [c, colourImages(c)[0]])
                      .filter(([, url]) => !!url),
                  )}
                  selected={selectedColor}
                  onSelect={chooseColor}
                  unavailable={unavailableColors}
                  error={
                    missingChoices.includes("color")
                      ? "Please select a colour"
                      : null
                  }
                />
                <OptionPicker
                  id="choose-size"
                  label="Size"
                  type="size"
                  options={sortSizes(sizeOptions)}
                  selected={selectedSize}
                  onSelect={chooseSize}
                  unavailable={unavailableSizes}
                  error={
                    missingChoices.includes("size")
                      ? "Please select a size"
                      : null
                  }
                  aside={
                    <div className="flex items-center gap-3 [&_button]:text-xs [&_button]:uppercase [&_button]:tracking-[0.16em] [&_button]:text-muted-foreground hover:[&_button]:text-foreground">
                      <SizeGuideModal
                        categoryId={product.category_id}
                        vendorId={product.vendor_id}
                      />
                      {AI_SIZE_FINDER_ENABLED && (
                        <SizeRecommender
                          productId={product.id}
                          availableSizes={availableSizes}
                          onSizeRecommended={chooseSize}
                        />
                      )}
                    </div>
                  }
                />
                {soldOutTerms && (
                  <div
                    className="border border-gold/40 bg-ivory p-4"
                    role="note"
                  >
                    <p className="flex items-center gap-2 text-sm font-medium">
                      <Scissors className="h-4 w-4 shrink-0 text-gold" />
                      {fromStockQty > 0
                        ? `Only ${fromStockQty} in stock${selectedSize ? ` in size ${selectedSize}` : ""} - the boutique will make the other ${madeToOrderQty} for you`
                        : `${selectedSize ? `Size ${selectedSize} is sold out` : "This piece is sold out"} - the boutique will make it for you`}
                    </p>
                    <ul className="mt-2.5 list-disc space-y-1 pl-5 text-xs leading-relaxed text-muted-foreground">
                      {fromStockQty > 0 && (
                        <li>
                          {fromStockQty} × {inr(currentPrice)} from stock +{" "}
                          {madeToOrderQty} × {inr(piecePrice)} make to order ={" "}
                          <strong className="text-foreground">
                            {inr(
                              fromStockQty * currentPrice +
                                madeToOrderQty * piecePrice,
                            )}
                          </strong>
                          , GST included. Only the Make to order pieces have the
                          extra charge.
                        </li>
                      )}
                      <li>
                        {madeToOrderExtra > 0 ? (
                          <>
                            Price: {inr(currentPrice)} + {inr(madeToOrderExtra)}{" "}
                            Make to order charge
                            {soldOutTerms.pct
                              ? ` (${soldOutTerms.pct}%)`
                              : ""}{" "}
                            ={" "}
                            <strong className="text-foreground">
                              {inr(piecePrice)}
                            </strong>{" "}
                            per piece, GST included.
                          </>
                        ) : (
                          <>
                            Price: {inr(currentPrice)} per piece - no extra
                            charge for making it.
                          </>
                        )}
                      </li>
                      <li>
                        {estimatedDays
                          ? `${estimatedDays} to ship, making and our quality check included.`
                          : `Estimated ${soldOutTerms.days} extra days to make it.`}{" "}
                        {fromStockQty > 0 &&
                          "The pieces from stock ship with them. "}
                        The delivery date below includes this.
                      </li>
                      <li>
                        Pay online - Cash on Delivery isn't available for Make
                        to order pieces.
                      </li>
                      <li>
                        You can cancel within 24 hours of ordering.{" "}
                        {isRefundable
                          ? "Returns as usual for this piece."
                          : "This piece isn't returnable."}
                      </li>
                    </ul>
                  </div>
                )}
              </div>

              <div className={cn(CUSTOMISATION_ENABLED && "mt-7")}>
                <ProductCustomiser
                  setup={customisationSetup}
                  basePrice={currentPrice}
                  value={customiser}
                  onChange={setCustomiser}
                  userId={user?.id ?? null}
                />
              </div>

              {/* Actions (none for staff, who only look) */}
              {!viewOnly && (
                <div ref={actionsRef} className="mt-8 space-y-3">
                  <div className="flex items-center gap-4">
                    <span className="text-[12px] font-medium uppercase tracking-[0.2em]">
                      Quantity
                    </span>
                    <div className="flex h-12 shrink-0 items-center border border-foreground/20">
                      <button
                        type="button"
                        onClick={() =>
                          setQuantity((prev) => Math.max(1, prev - 1))
                        }
                        className="flex h-full w-10 items-center justify-center hover:text-primary disabled:opacity-30"
                        disabled={quantity <= 1}
                        aria-label="Decrease quantity"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span
                        className="w-8 text-center text-sm tabular-nums"
                        aria-live="polite"
                      >
                        {quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setQuantity((prev) => Math.min(maxQuantity, prev + 1))
                        }
                        className="flex h-full w-10 items-center justify-center hover:text-primary disabled:opacity-30"
                        disabled={soldOut || quantity >= maxQuantity}
                        aria-label="Increase quantity"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <WishlistButton
                      productId={product.id}
                      variant="text"
                      className="ml-auto"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleBuyNow}
                    disabled={soldOut}
                    className="h-12 w-full bg-primary text-[11px] font-medium uppercase tracking-[0.22em] text-primary-foreground transition-colors hover:bg-maroon-deep disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground"
                  >
                    {soldOut ? "Out of Stock" : "Buy Now"}
                  </button>
                  <div className={cn("grid gap-3", !soldOut && "grid-cols-2")}>
                    <a
                      {...stylistLink}
                      className={cn(
                        whatsappGreen,
                        "gap-1.5 px-1 tracking-[0.06em] sm:gap-2 sm:tracking-[0.16em]",
                      )}
                    >
                      <WhatsAppIcon className="h-5 w-5 shrink-0" /> Speak to a
                      stylist
                    </a>
                    {!soldOut && (
                      <button
                        type="button"
                        onClick={handleAddToCart}
                        className="h-12 border border-primary text-[11px] font-medium uppercase tracking-[0.22em] text-primary transition-colors hover:bg-primary/10"
                      >
                        Add to Cart
                      </button>
                    )}
                  </div>
                  {/* Stock Notification for Out of Stock */}
                  {soldOut && (
                    <StockNotificationButton
                      productId={product.id}
                      productName={product.name}
                    />
                  )}
                </div>
              )}

              {/* AllBoutiqs' Google rating (client, 19 Dec 2026): hidden until
                  there are Google reviews, and for staff looking only. */}
              {!viewOnly && <GoogleRatingBadge className="mt-5" />}

              <div className="mt-5 flex items-center justify-between gap-4">
                {viewOnly ? (
                  <span />
                ) : (
                  <SocialShareButtons
                    url={`${window.location.origin}${location.pathname}`}
                    title={product.name}
                    description={product.description || undefined}
                  />
                )}
                <span className="text-xs text-muted-foreground">
                  Code: {productCode}
                </span>
              </div>

              {/* Virtual Try-On (hidden for now - src/lib/aiFeatures.ts) */}
              {VIRTUAL_TRY_ON_ENABLED && (
                <div className="mt-6">
                  <VirtualTryOn
                    productName={product.name}
                    productImageUrl={product.images?.[0]}
                  />
                </div>
              )}

              {/* Delivery + services */}
              <div className="mt-8 border border-border">
                {product.vendor_id && (
                  <div className="border-b border-border p-5">
                    <p className="mb-3 text-[12px] font-medium uppercase tracking-[0.2em]">
                      Delivery date
                    </p>
                    <DeliveryEstimate
                      vendorId={product.vendor_id}
                      productId={product.id}
                      soldOutMadeToOrder={madeToOrderQty > 0}
                      customised={isCustomised}
                    />
                    <p className="mt-2.5 text-xs text-muted-foreground">
                      {madeToOrder || sizeMadeToOrder
                        ? "Made for you after you order - this date includes making it and our quality check."
                        : "This date includes our quality check before it ships to you."}
                    </p>
                  </div>
                )}
                <ul className="grid sm:grid-cols-2">
                  {services.map(({ icon: Icon, title, text, link }, i) => (
                    <li
                      key={title}
                      className={cn(
                        "flex gap-3 p-5",
                        i > 0 && "border-t border-border",
                        i < 2 && "sm:border-t-0",
                        i % 2 === 1 && "sm:border-l",
                        // An odd one out fills the last row.
                        i === services.length - 1 &&
                          i % 2 === 0 &&
                          "sm:col-span-2",
                      )}
                    >
                      <Icon
                        className="mt-0.5 h-5 w-5 shrink-0 text-gold"
                        strokeWidth={1.5}
                      />
                      <div>
                        <p className="text-sm font-medium">{title}</p>
                        <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                          {text}
                        </p>
                        {link && (
                          <Link
                            to={link.to}
                            className="mt-1 inline-block text-xs text-primary underline underline-offset-4 hover:text-maroon-deep"
                          >
                            {link.label}
                          </Link>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Details */}
              <Accordion
                type="multiple"
                defaultValue={["description"]}
                className="mt-8 border-t border-border"
              >
                <AccordionItem value="description" className="border-border">
                  <AccordionTrigger className="py-5 text-[12px] font-medium uppercase tracking-[0.2em] hover:no-underline">
                    Description
                  </AccordionTrigger>
                  <AccordionContent className="whitespace-pre-line pb-6 text-[15px] leading-relaxed text-foreground/80">
                    {product.description || "No description available."}
                  </AccordionContent>
                </AccordionItem>

                <AccordionItem value="details" className="border-border">
                  <AccordionTrigger className="py-5 text-[12px] font-medium uppercase tracking-[0.2em] hover:no-underline">
                    Product details
                  </AccordionTrigger>
                  <AccordionContent className="pb-6">
                    <dl className="grid grid-cols-2 gap-x-6 gap-y-4">
                      {product.specifications.map((spec, i) => (
                        <div key={i}>
                          <dt className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
                            {spec.label}
                          </dt>
                          <dd className="mt-0.5 text-sm">
                            {spec.value || "-"}
                          </dd>
                        </div>
                      ))}
                      <div>
                        <dt className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
                          Availability
                        </dt>
                        <dd className="mt-0.5 text-sm">
                          {/* The chosen size / colour's own stock, not the whole product's. */}
                          {madeToOrder
                            ? estimatedDays
                              ? `${estimatedDays} to ship - made after you order`
                              : "Made after you order"
                            : sizeMadeToOrder
                              ? `Sold out${selectedSize ? ` in size ${selectedSize}` : ""} - made for you${
                                  estimatedDays
                                    ? `, ${estimatedDays.toLowerCase()} to ship`
                                    : ""
                                }`
                              : currentStock > 0
                                ? `In stock (${currentStock} available${
                                    [selectedSize, selectedColor].some(Boolean)
                                      ? ` in ${[selectedSize, selectedColor].filter(Boolean).join(" / ")}`
                                      : ""
                                  })${makesToOrder ? " - more as Make to order" : ""}`
                                : "Out of stock"}
                        </dd>
                      </div>
                      {vendorInfo && (
                        <div>
                          <dt className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
                            Returns
                          </dt>
                          <dd className="mt-0.5 text-sm">
                            {returnsTitle} –{" "}
                            {returnsText.charAt(0).toLowerCase() +
                              returnsText.slice(1)}
                          </dd>
                        </div>
                      )}
                      {codAvailable && (
                        <div>
                          <dt className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
                            Payment
                          </dt>
                          <dd className="mt-0.5 text-sm">
                            {sizeMadeToOrder
                              ? "Online only for Make to order sizes"
                              : "Cash on Delivery available"}
                          </dd>
                        </div>
                      )}
                    </dl>
                  </AccordionContent>
                </AccordionItem>

                <AccordionItem value="legal" className="border-border">
                  <AccordionTrigger className="py-5 text-[12px] font-medium uppercase tracking-[0.2em] hover:no-underline">
                    Seller & product information
                  </AccordionTrigger>
                  <AccordionContent className="pb-6">
                    <dl className="space-y-3 text-sm">
                      <InfoRow label="Product code">{productCode}</InfoRow>
                      <InfoRow label="MRP">
                        {formatINR(product.compare_at_price ?? product.price)}{" "}
                        inclusive of all taxes
                      </InfoRow>
                      <InfoRow label="Sold by">
                        {vendorInfo
                          ? boutiqueLink(
                              "underline-offset-4 hover:text-primary hover:underline",
                              vendorInfo.name,
                            )
                          : "AllBoutiqs"}
                      </InfoRow>
                      <InfoRow label="Marketed / manufactured by">
                        {vendorInfo?.name || "AllBoutiqs"}
                        {vendorAddress && `, ${vendorAddress}`}
                      </InfoRow>
                      <InfoRow label="Net quantity">
                        {product.net_quantity}
                      </InfoRow>
                      <InfoRow label="Country of origin">
                        {product.country_of_origin}
                      </InfoRow>
                      <InfoRow label="Customer care address">
                        {vendorInfo ? (
                          <>
                            {vendorAddress && `${vendorAddress}. `}
                            {vendorInfo.contact_email &&
                              `Email: ${vendorInfo.contact_email}`}
                          </>
                        ) : (
                          `${COMPANY.supportEmail} · ${COMPANY.supportPhone}`
                        )}
                      </InfoRow>
                      <InfoRow label="AllBoutiqs customer care">
                        {COMPANY.supportEmail} · {COMPANY.supportPhone} ·
                        WhatsApp {COMPANY.whatsapp}
                      </InfoRow>
                      <InfoRow label="Commodity">
                        {category?.name || "Fashion"}
                      </InfoRow>
                    </dl>
                  </AccordionContent>
                </AccordionItem>
              </Accordion>

              {/* The boutique */}
              {vendorInfo &&
                boutiqueLink(
                  "group mt-8 flex items-center gap-4 bg-ivory p-5",
                  <>
                    <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full border border-gold/30 bg-background">
                      {boutique?.logo_url ? (
                        <img
                          src={boutique.logo_url}
                          alt=""
                          className="h-full w-full object-cover"
                          loading="lazy"
                        />
                      ) : (
                        <span className="font-serif text-2xl text-primary">
                          {vendorInfo.name.charAt(0).toUpperCase()}
                        </span>
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="eyebrow block text-muted-foreground">
                        Sold by
                      </span>
                      <span className="mt-1 block font-serif text-xl leading-tight group-hover:text-primary">
                        {vendorInfo.name}
                      </span>
                      {boutique?.description && (
                        <span className="mt-1 line-clamp-2 block text-xs leading-relaxed text-muted-foreground">
                          {boutique.description}
                        </span>
                      )}
                      {vendorAddress && (
                        <span className="mt-1.5 block text-xs leading-relaxed text-muted-foreground">
                          {vendorAddress}
                        </span>
                      )}
                      {vendorInfo.gst_number && (
                        <span className="mt-0.5 block text-xs text-muted-foreground">
                          GSTIN {vendorInfo.gst_number}
                        </span>
                      )}
                    </span>
                    {!viewOnly && (
                      <ArrowRight className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-1" />
                    )}
                  </>,
                )}

              <GrievanceOfficerNote className="mt-8" />
            </div>
          </div>
        </div>
        <div className="border-t">
          <GoogleReviews />
        </div>

        {/* AI Complete the Look (hidden for now - src/lib/aiFeatures.ts) */}
        {!viewOnly && COMPLETE_THE_LOOK_ENABLED && (
          <CompleteTheLook productId={product.id} />
        )}

        {/* Product Reviews Section */}
        <section
          id="reviews"
          className="scroll-mt-32 border-t border-border py-14 md:py-20"
        >
          <div className="store-container">
            <ProductReviews productId={product.id} readOnly={viewOnly} />
          </div>
        </section>

        {!viewOnly && (
          <>
            <RelatedProducts
              currentProductId={product.id}
              categorySlug={category?.slug}
              vendor={
                vendorInfo && product.vendor_id
                  ? {
                      id: product.vendor_id,
                      name: vendorInfo.name,
                      slug: vendorInfo.slug,
                    }
                  : null
              }
            />

            <div className="border-t border-border">
              <RecentlyViewedProducts excludeProductId={product.id} />
            </div>
          </>
        )}
      </main>

      {!viewOnly && <Footer />}

      {/* Phones: Chat + Buy Now while the main buttons are off screen */}
      {!viewOnly && (
        <div
          className={cn(
            "fixed inset-x-0 bottom-0 z-40 border-t border-border bg-ivory/95 backdrop-blur-md transition-transform duration-300 lg:hidden",
            showStickyBar ? "translate-y-0" : "translate-y-full",
          )}
          aria-hidden={!showStickyBar}
        >
          <div className="store-container flex items-center gap-3 py-3">
            <a
              {...stylistLink}
              tabIndex={showStickyBar ? 0 : -1}
              aria-label="Chat on WhatsApp: speak to a stylist"
              className={cn(whatsappGreen, "shrink-0 gap-2 px-6 tracking-[0.16em]")}
            >
              <WhatsAppIcon className="h-5 w-5 shrink-0" /> Chat
            </a>
            <button
              type="button"
              onClick={handleBuyNow}
              disabled={soldOut}
              tabIndex={showStickyBar ? 0 : -1}
              className="h-12 flex-1 bg-primary text-[11px] font-medium uppercase tracking-[0.22em] text-primary-foreground disabled:bg-muted disabled:text-muted-foreground"
            >
              {soldOut ? "Out of Stock" : "Buy Now"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function InfoRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-1 sm:grid-cols-[180px_1fr] sm:gap-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
