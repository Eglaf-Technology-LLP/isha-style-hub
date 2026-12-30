import { useIsFocused } from '@react-navigation/native';
import { Image } from 'react-native';
import { useGo, useParams } from '@/navigation';
import {
  ArrowRight,
  BadgeCheck,
  Banknote,
  Earth,
  Heart,
  Minus,
  Plus,
  RotateCcw,
  Scissors,
  Share2,
  ShieldCheck,
  Truck,
} from 'lucide-react-native';
import { useQueryClient } from '@tanstack/react-query';
import { ComponentRef, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Linking,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/AppHeader';
import { WhatsAppIcon } from '@/components/BrandIcons';
import { ColourBoxes } from '@/components/ColourBoxes';
import { Customiser } from '@/components/Customiser';
import { GoogleRatingBadge, GoogleReviews } from '@/components/GoogleReviews';
import { GrievanceOfficerNote } from '@/components/GrievanceOfficerNote';
import { Chip, Sheet } from '@/components/Listing';
import { PagePhoto, PhotoViewer } from '@/components/PhotoViewer';
import { GalleryVideo, VideoFrame } from '@/components/ProductVideo';
import { RecentlyViewedRail } from '@/components/HomeSections';
import { ProductRail } from '@/components/ProductLists';
import {
  Accordion,
  DeliveryCheck,
  InfoRow,
  NotifyMe,
  RatingLine,
  Reviews,
  SizeGuideLink,
} from '@/components/ProductExtras';
import { CONFIG } from '@/config';
import { LEGAL_PATHS } from '@/content/legal';
import { useVendorInfo, vendorAddressLine } from '@/lib/productExtras';
import { sortSizes } from '@/lib/listing';
import { mediaItems, shopperVideo, type MediaItem } from '@/lib/productMedia';
import {
  returnWindowAdjective,
  returnWindowSpan,
  useReturnWindowHours,
} from '@/lib/settings';
import {
  Button,
  Eyebrow,
  Placeholder,
  Sans,
  Serif,
  Touch,
} from '@/components/ui';
import {
  colorOf,
  defaultVariant,
  displayPrice,
  productColors,
  productSizes,
  sizeOf,
  useBoutiques,
  useCategories,
  useProduct,
  useRelatedProducts,
  variantImages,
  variantPrice,
} from '@/lib/catalog';
import { colourCodes } from '@/lib/colors';
import { daysUntil } from '@/lib/dates';
import { discountPercent, formatINR } from '@/lib/format';
import { success, tap } from '@/lib/haptics';
import { metaAddToCart, metaViewContent } from '@/lib/metaEvents';
import { useRecentActions } from '@/lib/recentlyViewed';
import { CartItem, newLineId, useCart, useWishlist } from '@/lib/stores';
import {
  buildCustomisation,
  customisationPrice,
  emptyCustomiser,
  readSetup,
} from '@/lib/customisation';
import { toast } from '@/lib/toast';
import { useBuyNow } from '@/lib/checkout';
import { guestCheckoutQuery, useGuestCheckout } from '@/lib/guestCheckout';
import { useShipsBy } from '@/lib/shipsBy';
import {
  groupKeyOf,
  groupLines,
  groupQuantity,
  replaceGroupLines,
} from '@/lib/cartSplit';
import {
  MADE_TO_ORDER_MAX_QUANTITY,
  readSoldOutSetup,
  soldOutTermsFor,
  takesSoldOutOrders,
} from '@/lib/soldOutMadeToOrder';
import { useSession } from '@/lib/auth';
import { SITE_URL } from '@/lib/supabase';
import { sizedPhoto } from '@/lib/photo';
import { colors, fonts } from '@/theme';

export default function ProductScreen() {
  const { id } = useParams<'Product'>();
  const go = useGo();
  const insets = useSafeAreaInsets();
  const { width, height: windowHeight } = useWindowDimensions();
  const { data: product, isLoading } = useProduct(id);
  // The bottom bar (Chat + Buy now) shows while the page's own buttons are
  // off screen, above or below.
  const [showBar, setShowBar] = useState(true);
  const actionsAt = useRef<{ top: number; bottom: number } | null>(null);
  const scrollTop = useRef(0);
  const viewHeight = useRef(0);
  const updateBar = () => {
    const at = actionsAt.current;
    if (!at || !viewHeight.current) return;
    setShowBar(
      at.bottom < scrollTop.current ||
        at.top > scrollTop.current + viewHeight.current,
    );
  };
  // Home's "Recently viewed" row: this piece goes to the front.
  const { add: addRecent } = useRecentActions();
  useEffect(() => {
    if (product?.id) addRecent(product.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product?.id]);
  // Meta ViewContent, once per product opened (website ProductDetail), at
  // the price the page opens on.
  const viewSent = useRef<string | null>(null);
  useEffect(() => {
    if (!product || viewSent.current === product.id) return;
    viewSent.current = product.id;
    metaViewContent({
      id: product.id,
      name: product.name,
      price: displayPrice(product),
    });
  }, [product]);
  // "More from <boutique>" and "You may also like", picked by the database
  // (storefront_related) - not from the whole catalogue.
  const { data: related } = useRelatedProducts(id);
  const replaceCartItems = useCart(st => st.replaceItems);
  const setBuyNow = useBuyNow(st => st.set);
  const signedIn = useSession(st => st.status === 'signed-in');
  // Checkout without signing in, where the server takes it.
  const { data: guestCheckout } = useGuestCheckout();
  const qc = useQueryClient();
  const wished = useWishlist(st => (id ? st.ids.includes(id) : false));
  const toggleWish = useWishlist(st => st.toggle);

  const [size, setSize] = useState<string | null>(null);
  const [color, setColor] = useState<string | null>(null);
  // The photo on screen, for the set of photos it belongs to (another
  // colour's photos start from the first again).
  const [photoAt, setPhotoAt] = useState({ gallery: '', index: 0 });
  const [missing, setMissing] = useState<string | null>(null);
  // "Customise this piece" (products a boutique made customisable).
  const [customiser, setCustomiser] = useState(emptyCustomiser);
  const [added, setAdded] = useState(false);
  // Add to bag without a size: the size picker opens from the bottom (Myntra-style).
  const [chooser, setChooser] = useState(false);
  const [chooserFor, setChooserFor] = useState<'bag' | 'buy'>('bag');
  // Full screen, opened at the tapped photo or the video (an index among
  // the photos and the video together, as in the gallery).
  const [viewer, setViewer] = useState<number | null>(null);
  const gallery = useRef<FlatList<MediaItem>>(null);
  const focused = useIsFocused();
  // How many of the chosen piece (website ProductDetail's - / + stepper).
  const [quantity, setQuantity] = useState(1);
  // Two fingers on a gallery photo (zooming): the page and the gallery
  // don't scroll meanwhile.
  const [pinching, setPinching] = useState(false);
  // The page, and where its Google reviews start (the rating badge scrolls
  // there).
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const reviewsY = useRef(0);

  // Small to big, as on the website.
  const sizes = product ? sortSizes(productSizes(product)) : [];
  const colours = product ? productColors(product) : [];
  const variant = useMemo(() => {
    if (!product) return null;
    // Nothing chosen yet (first frame): the default variant, so its price -
    // the one on the product card - shows from the start.
    if (size == null && color == null) return defaultVariant(product);
    const matches = product.variants.filter(
      v =>
        (!sizes.length || sizeOf(v) === size) &&
        (!colours.length || colorOf(v) === color),
    );
    // Same rule as the default: the first in stock, else the first.
    return matches.find(v => v.stock > 0) ?? matches[0] ?? null;
  }, [product, size, color, sizes.length, colours.length]);
  // As on the website: a size and a colour are always chosen - on opening,
  // the first variant in stock (else the first); changing one keeps the
  // pair a real variant (another colour in that size, or another size in
  // that colour).
  useEffect(() => {
    if (!product) return;
    const pick = defaultVariant(product);
    setSize(pick ? sizeOf(pick) : null);
    setColor(pick ? colorOf(pick) : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product?.id]);
  const chooseSize = (sz: string) => {
    setSize(sz);
    const vs = product?.variants ?? [];
    if (
      vs.length &&
      color &&
      !vs.some(v => sizeOf(v) === sz && colorOf(v) === color)
    ) {
      const alt =
        vs.find(v => sizeOf(v) === sz && v.stock > 0) ??
        vs.find(v => sizeOf(v) === sz);
      setColor(alt ? colorOf(alt) : null);
    }
  };
  const chooseColor = (c: string) => {
    setColor(c);
    const vs = product?.variants ?? [];
    if (
      vs.length &&
      size &&
      !vs.some(v => colorOf(v) === c && sizeOf(v) === size)
    ) {
      const alt =
        vs.find(v => colorOf(v) === c && v.stock > 0) ??
        vs.find(v => colorOf(v) === c);
      setSize(alt ? sizeOf(alt) : null);
    }
  };
  const { data: vendorInfo } = useVendorInfo(product?.vendor_id);
  const { data: boutiques = [] } = useBoutiques();
  // The "Commodity" row: the product's category (website ProductDetail).
  const { data: categories = [] } = useCategories();
  // One return window for every boutique, set by AllBoutiqs (24 hours).
  const windowHours = useReturnWindowHours();

  // The chosen size / colour's own price and stock, not the whole product's
  // (website 7a1decb).
  const price = product ? variantPrice(product, variant) : 0;
  const stock = product
    ? variant
      ? variant.stock
      : product.stock_quantity
    : 0;
  // "When a size sells out" (Ready to Ship): sold-out sizes made to order,
  // or left off the page - src/lib/soldOutMadeToOrder.ts (website c9475fd).
  const soldOutSetup = readSoldOutSetup(product);
  // A Made to Order listing has no stock: it's made after every order.
  const listingMadeToOrder = !!product?.made_to_order;
  // The boutique makes this piece to order once its stock runs out.
  const makesToOrder =
    !!product && !listingMadeToOrder && takesSoldOutOrders(soldOutSetup);
  const stockLeft = Math.max(0, stock);
  // This size has none left, but the boutique makes it to order.
  const sizeMadeToOrder = makesToOrder && stock <= 0;
  // The most of this piece that can be ordered: its stock, or the stock +
  // 10 made to order (a Made to Order listing: 10).
  const maxQuantity = listingMadeToOrder
    ? MADE_TO_ORDER_MAX_QUANTITY
    : makesToOrder
    ? stockLeft + MADE_TO_ORDER_MAX_QUANTITY
    : stockLeft;
  // Another size / colour with fewer pieces: the quantity can't stay above.
  const qty = maxQuantity > 0 ? Math.min(quantity, maxQuantity) : quantity;
  // Pieces above the stock are made to order with these terms (client, 2
  // Dec 2026, website f3a5785): 2 in stock and 5 wanted = 2 at the normal
  // price + 3 with the Make to order charge and days (cartSplit.ts).
  const madeToOrderQty = makesToOrder ? Math.max(0, qty - stockLeft) : 0;
  const fromStockQty = qty - madeToOrderQty;
  const madeToOrderTerms = makesToOrder
    ? soldOutTermsFor(soldOutSetup, price)
    : null;
  const soldOutTerms = madeToOrderQty > 0 ? madeToOrderTerms : null;
  const madeToOrderExtra = soldOutTerms?.extra ?? 0;
  // "Estimated N days" = the days to the day it ships (making + courier to
  // our centre + quality check, + a chosen customisation's days). Client,
  // 8 Dec 2026 (website 9e78485): on the product page the words "Made to
  // order" go and the days stay, with the word "Estimated". Nothing until
  // the date is known. The Delivery date box shows only "Delivery by".
  const customisedChoice = product
    ? buildCustomisation(
        readSetup(product as unknown as Record<string, unknown>),
        customiser,
        price,
      )
    : null;
  const isCustomised =
    !!customisedChoice &&
    'choice' in customisedChoice &&
    !!customisedChoice.choice;
  const { data: shipsByDate } = useShipsBy(product?.vendor_id, product?.id, {
    enabled: listingMadeToOrder || madeToOrderQty > 0,
    soldOutMadeToOrder: madeToOrderQty > 0,
    customised: isCustomised,
  });
  const shipsInDays = shipsByDate ? Math.max(daysUntil(shipsByDate), 0) : null;
  const estimatedDays =
    shipsInDays != null ? `Estimated ${shipsInDays} days` : null;

  if (isLoading) {
    return (
      <View style={{ flex: 1 }}>
        <AppHeader back />
        <ActivityIndicator color={colors.primary} style={{ marginTop: 64 }} />
      </View>
    );
  }
  if (!product) {
    return (
      <View style={{ flex: 1 }}>
        <AppHeader back />
        <View style={{ alignItems: 'center', padding: 32 }}>
          <Serif style={{ fontSize: 24, textAlign: 'center' }}>
            This piece isn't available
          </Serif>
          <Button
            label="Keep shopping"
            onPress={() => go('/category/all', { replace: true })}
            style={{ marginTop: 20, alignSelf: 'stretch' }}
          />
        </View>
      </View>
    );
  }

  const off = discountPercent(price, product.compare_at_price);
  // The chosen size / colour has none left (and isn't made to order).
  const soldOut = stock <= 0 && !listingMadeToOrder && !sizeMadeToOrder;
  // One piece with the made-to-order charge.
  const piecePrice = price + madeToOrderExtra;
  // A variant with its own photos (every size of a colour shares them)
  // replaces the product's photos while selected; otherwise the product's
  // own photos show (as on the website).
  const colourImages = (c: string | null) =>
    c
      ? variantImages(
          product.variants.find(
            v => colorOf(v) === c && variantImages(v).length > 0,
          ),
        )
      : [];
  const ownImages = variantImages(variant);
  const variantGallery = ownImages.length ? ownImages : colourImages(color);
  const images = variantGallery.length ? variantGallery : product.images;
  // The approved video sits among the photos where the boutique placed it
  // (website ProductMediaGallery).
  const video = shopperVideo(product);
  const media = mediaItems(images, video);
  const videoIndex = media.findIndex(m => m.kind === 'video');
  const galleryKey = media.map(m => m.src).join('|');
  const photo = photoAt.gallery === galleryKey ? photoAt.index : 0;
  // Each colour's first photo: when any colour has one, the colours show as
  // small photo boxes (a colour without a photo shows its swatch).
  const thumbnails: Record<string, string> = {};
  for (const c of colours) {
    const first = colourImages(c)[0];
    if (first) thumbnails[c] = first;
  }
  const photoBoxes = Object.keys(thumbnails).length > 0;
  const swatches = colourCodes(product.variants);
  // Nothing is unavailable on a piece made to order (a Made to Order
  // listing, or sold-out sizes made to order).
  const anyMadeToOrder = listingMadeToOrder || takesSoldOutOrders(soldOutSetup);
  const unavailableColours = new Set(
    anyMadeToOrder
      ? []
      : colours.filter(
          c => !product.variants.some(v => colorOf(v) === c && v.stock > 0),
        ),
  );
  // Customisation: the boutique's % of the chosen piece's price, on top.
  const customisationSetup = readSetup(
    product as unknown as Record<string, unknown>,
  );
  const customised = buildCustomisation(customisationSetup, customiser, price);
  const customisationExtra =
    'choice' in customised ? customisationPrice(customised.choice) : 0;
  const returnable =
    product.is_returnable !== false && vendorInfo?.returns_enabled !== false;
  const codAvailable =
    product.cod_available !== false && vendorInfo?.cod_enabled !== false;
  // Short enough that the name and price show above the Chat + Buy now bar
  // on the first screen (client, 30 Dec 2026): 290 = app bar, title, price
  // and the bar itself.
  const photoHeight = Math.round(
    Math.min(
      (width * 4) / 3,
      Math.max(300, windowHeight - insets.top - insets.bottom - 290),
    ),
  );
  const boutique = product.vendor_id
    ? boutiques.find(b => b.id === product.vendor_id)
    : undefined;
  // The return line follows the product's Returnable switch; Cash on
  // Delivery says whether it's available; the country of origin is the
  // product's own field (website a12bffc, client corrections 2.4).
  const returnsTitle = returnable
    ? `${returnWindowAdjective(windowHours)} returns`
    : 'Not returnable';
  const returnsText = returnable
    ? `Return within ${returnWindowSpan(windowHours)} of delivery`
    : `Damaged, defective or wrong item: report within ${returnWindowSpan(
        windowHours,
      )} of delivery`;

  // A size is out of stock when no variant with it in the chosen colour has
  // any (any colour, when the chosen one doesn't come in that size) - as on
  // the live website's ProductDetail. Still pickable (Notify me).
  const sizeAvailable = (sz: string) => {
    if (anyMadeToOrder) return true;
    const pool = product.variants.filter(v => sizeOf(v) === sz);
    const inColour = color ? pool.filter(v => colorOf(v) === color) : [];
    return (inColour.length ? inColour : pool).some(v => v.stock > 0);
  };
  // "Hide that size": sold-out sizes are left off (the chosen one stays,
  // shown sold out). When every size is sold out they all show, sold out.
  const sizeOptions =
    soldOutSetup.action === 'hide' && sizes.some(sizeAvailable)
      ? sizes.filter(sz => sizeAvailable(sz) || sz === size)
      : sizes;

  // The chosen piece as a bag line from stock - or, when a size / colour is
  // still missing, the picker slides up (and remembers which button was
  // pressed). Pieces above the stock become a made-to-order line with its
  // extra charge and days (groupLines, website f3a5785).
  const chosenItem = (forAction: 'bag' | 'buy'): CartItem | null => {
    const need = [
      sizes.length && !size ? 'size' : null,
      colours.length && !color ? 'colour' : null,
    ].filter(Boolean);
    if (
      need.length ||
      (product.variants.length && (sizes.length || colours.length) && !variant)
    ) {
      setMissing(
        need.length === 2
          ? 'Please select a size and a colour'
          : `Please select a ${need[0] ?? 'size'}`,
      );
      tap();
      setChooserFor(forAction);
      setChooser(true);
      return null;
    }
    setMissing(null);
    setChooser(false);
    if ('error' in customised) {
      toast(customised.error);
      return null;
    }
    const customisation = customised.choice;
    const options = [
      ...(size ? [{ name: 'Size', value: size }] : []),
      ...(color ? [{ name: 'Colour', value: color }] : []),
    ];
    return {
      productId: product.id,
      productName: product.name,
      // The chosen colour's own photo, when it has one.
      productImage: images[0] ?? product.images[0] ?? null,
      vendorId: product.vendor_id,
      variantId:
        variant?.id ??
        `${product.id}-${size || 'default'}-${color || 'default'}`,
      variantTitle: [size, color].filter(Boolean).join(' / ') || 'Default',
      price: {
        amount: String(
          price + (customisation ? customisationPrice(customisation) : 0),
        ),
        currencyCode: 'INR',
      },
      quantity: qty,
      selectedOptions: options,
      sku: variant?.sku || product.sku || null,
      // A customised piece is its own bag line, priced with its
      // customisation (as on the website).
      ...(customisation
        ? { lineId: newLineId(), customisation, basePrice: String(price) }
        : {}),
    };
  };

  // - / + as on the website: up to the stock, or the stock + 10 when the
  // boutique makes it to order.
  const quantityRow = (
    <View style={styles.qtyRow}>
      <Text style={styles.qtyLabel}>Quantity</Text>
      <View style={styles.stepper}>
        <Touch
          haptic
          hitSlop={6}
          disabled={qty <= 1}
          style={[styles.step, qty <= 1 && styles.faint]}
          onPress={() => setQuantity(Math.max(1, qty - 1))}
          accessibilityLabel="Decrease quantity"
          accessibilityState={{ disabled: qty <= 1 }}
        >
          <Minus size={15} color={colors.foreground} />
        </Touch>
        <Text style={styles.qty} accessibilityLiveRegion="polite">
          {qty}
        </Text>
        <Touch
          haptic
          hitSlop={6}
          disabled={soldOut || qty >= maxQuantity}
          style={[styles.step, (soldOut || qty >= maxQuantity) && styles.faint]}
          onPress={() => setQuantity(Math.min(maxQuantity, qty + 1))}
          accessibilityLabel="Increase quantity"
          accessibilityState={{ disabled: soldOut || qty >= maxQuantity }}
        >
          <Plus size={15} color={colors.foreground} />
        </Touch>
      </View>
      <Touch
        haptic
        style={styles.wishBtn}
        onPress={() => toggleWish(product.id)}
        accessibilityLabel={wished ? 'Remove from wishlist' : 'Add to wishlist'}
      >
        <Heart
          size={20}
          color={colors.destructive}
          fill={wished ? colors.destructive : 'transparent'}
        />
        <Text style={styles.wishText}>Wishlist</Text>
      </Touch>
    </View>
  );

  // Help from AllBoutiqs, never the boutique directly: WhatsApp with the
  // piece's name and link already written. Green, below Buy now and half and
  // half with Add to bag; "Chat" in the bottom bar (client, 30 Dec 2026).
  const openStylist = () =>
    Linking.openURL(
      `${CONFIG.whatsappUrl}?text=${encodeURIComponent(
        `Hi AllBoutiqs, I'd like help with this piece: ${product.name} - ${SITE_URL}/product/${product.id}`,
      )}`,
    );

  // A sold-out size the boutique makes to order: the charge, the days,
  // online-only payment and the 24-hour cancel spelled out (website
  // c9475fd, a4e8e67).
  const madeToOrderNote = soldOutTerms ? (
    <View style={styles.mtoNote} accessibilityRole="summary">
      <View style={styles.mtoHead}>
        <Scissors size={16} color={colors.gold} strokeWidth={1.7} />
        <Text style={styles.mtoTitle}>
          {fromStockQty > 0
            ? `Only ${fromStockQty} in stock${
                size ? ` in size ${size}` : ''
              } - the boutique will make the other ${madeToOrderQty} for you`
            : `${
                size ? `Size ${size} is sold out` : 'This piece is sold out'
              } - the boutique will make it for you`}
        </Text>
      </View>
      {fromStockQty > 0 ? (
        <Bullet>
          {fromStockQty} × {formatINR(price)} from stock + {madeToOrderQty} ×{' '}
          {formatINR(piecePrice)} make to order ={' '}
          <Text style={styles.mtoStrong}>
            {formatINR(fromStockQty * price + madeToOrderQty * piecePrice)}
          </Text>
          , GST included. Only the Make to order pieces have the extra charge.
        </Bullet>
      ) : null}
      <Bullet>
        {madeToOrderExtra > 0 ? (
          <>
            Price: {formatINR(price)} + {formatINR(madeToOrderExtra)} Make to
            order charge
            {soldOutTerms.pct ? ` (${soldOutTerms.pct}%)` : ''} ={' '}
            <Text style={styles.mtoStrong}>{formatINR(piecePrice)}</Text> per
            piece, GST included.
          </>
        ) : (
          `Price: ${formatINR(
            price,
          )} per piece - no extra charge for making it.`
        )}
      </Bullet>
      <Bullet>
        {estimatedDays
          ? `${estimatedDays} to ship, making and our quality check included.`
          : `Estimated ${soldOutTerms.days} extra days to make it.`}{' '}
        {fromStockQty > 0 ? 'The pieces from stock ship with them. ' : ''}
        The delivery date below includes this.
      </Bullet>
      <Bullet>
        Pay online - Cash on Delivery isn't available for Make to order pieces.
      </Bullet>
      <Bullet>
        You can cancel within 24 hours of ordering.{' '}
        {returnable
          ? 'Returns as usual for this piece.'
          : "This piece isn't returnable."}
      </Bullet>
    </View>
  ) : null;

  // How a piece splits: from stock first, the rest made to order when the
  // boutique makes it (website f3a5785).
  const splitOptions = {
    available: stockLeft,
    terms: madeToOrderTerms,
    listingMadeToOrder,
  };

  // Joins what's already in the bag for this size, never above the most
  // that can be ordered; the pieces above the stock are made to order.
  const addToBag = () => {
    if (added) return go('/bag');
    const item = chosenItem('bag');
    if (!item) return;
    const key = groupKeyOf(item);
    const bag = useCart.getState().items;
    const inBag = groupQuantity(bag, key);
    const total = Math.min(inBag + item.quantity, maxQuantity);
    if (total <= inBag) {
      toast(
        `Your bag already has ${inBag} of this${
          size ? ` in size ${size}` : ''
        } - that's the most you can order.`,
      );
      return;
    }
    const madeBefore = bag
      .filter(i => i.soldOutTerms && groupKeyOf(i) === key)
      .reduce((s, i) => s + i.quantity, 0);
    const lines = groupLines(item, total, splitOptions);
    replaceCartItems(replaceGroupLines(bag, key, lines));
    // Meta AddToCart: the pieces chosen now (website addSelectedToCart).
    metaAddToCart(groupLines(item, item.quantity, splitOptions));
    const madeAfter = lines.find(l => l.soldOutTerms)?.quantity ?? 0;
    const addedNow = total - inBag;
    // More made to order than the page said: the bag already holds the
    // stock.
    const madeExtra = madeAfter - madeBefore - madeToOrderQty;
    if (madeExtra > 0)
      toast(
        `Added to bag - make to order. All ${stockLeft} in stock${
          size ? ` in size ${size}` : ''
        } ${
          stockLeft === 1 ? 'is' : 'are'
        } already in your bag, so the boutique makes ${
          madeExtra === 1 ? 'this one' : `${madeExtra} of these`
        }: check the extra charge and delivery time in your bag.`,
        { important: true },
      );
    else if (addedNow < item.quantity)
      toast(`Added ${addedNow} to bag - the most you can order`);
    if (item.customisation) setCustomiser(emptyCustomiser);
    success();
    setAdded(true);
  };

  // Buy now: only this piece goes to checkout; the bag stays as it is.
  const buyNow = async () => {
    const item = chosenItem('buy');
    if (!item) return;
    setBuyNow(groupLines(item, item.quantity, splitOptions));
    tap();
    const support = signedIn
      ? null
      : guestCheckout ??
        (await qc.fetchQuery(guestCheckoutQuery).catch(() => null));
    go(signedIn || support?.available ? '/checkout?buyNow=1' : '/signin');
  };

  const buyNowButton = (
    <Button
      label={soldOut ? 'Out of Stock' : 'Buy now'}
      disabled={soldOut}
      style={styles.flexBtn}
      onPress={buyNow}
    />
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <AppHeader back />
      <ScrollView
        ref={scroller}
        contentContainerStyle={{ paddingBottom: 90 + insets.bottom }}
        showsVerticalScrollIndicator={false}
        scrollEnabled={!pinching}
        scrollEventThrottle={32}
        onScroll={e => {
          scrollTop.current = e.nativeEvent.contentOffset.y;
          updateBar();
        }}
        onLayout={e => {
          viewHeight.current = e.nativeEvent.layout.height;
          updateBar();
        }}
      >
        {/* Gallery: spread two fingers on a photo to zoom in, pinch to zoom
            out; a tap opens it full screen (client, 8 Dec 2026). */}
        <View style={{ height: photoHeight, backgroundColor: colors.ivory }}>
          {media.length ? (
            <FlatList
              // Another colour's photos start from the first one again.
              key={galleryKey}
              ref={gallery}
              data={media}
              keyExtractor={(m, i) => `${i}-${m.kind}-${m.src}`}
              horizontal
              pagingEnabled
              scrollEnabled={!pinching}
              showsHorizontalScrollIndicator={false}
              onMomentumScrollEnd={e =>
                setPhotoAt({
                  gallery: galleryKey,
                  index: Math.round(e.nativeEvent.contentOffset.x / width),
                })
              }
              renderItem={({ item, index }) =>
                item.kind === 'video' ? (
                  <GalleryVideo
                    uri={item.src}
                    poster={images[0]}
                    width={width}
                    height={photoHeight}
                    playing={focused && viewer === null && photo === index}
                    label={product.name}
                    onOpen={() => setViewer(index)}
                  />
                ) : (
                  <PagePhoto
                    uri={item.src}
                    width={width}
                    height={photoHeight}
                    label={`${product.name}, photo ${item.imageIndex + 1}`}
                    onOpen={() => setViewer(index)}
                    onPinchChange={setPinching}
                  />
                )
              }
            />
          ) : (
            <Placeholder label={product.name.charAt(0)} />
          )}
          {/* The video in a small frame over the photos, when it isn't
              first. */}
          {video && videoIndex > 0 && photo !== videoIndex ? (
            <VideoFrame
              uri={video.url}
              poster={images[0]}
              playing={focused && viewer === null}
              label={product.name}
              onOpen={() => setViewer(videoIndex)}
            />
          ) : null}
          {media.length > 1 ? (
            <Text style={styles.counter}>
              {photo + 1} / {media.length}
            </Text>
          ) : null}
          <Touch
            hitSlop={8}
            style={styles.share}
            accessibilityLabel="Share"
            onPress={() =>
              Share.share({
                message: `${product.name} on AllBoutiqs: ${SITE_URL}/product/${product.id}`,
              })
            }
          >
            <Share2 size={18} color={colors.foreground} strokeWidth={1.7} />
          </Touch>
        </View>

        {/* Title and price */}
        <View style={styles.block}>
          {product.vendor?.name ? (
            <Touch
              onPress={() =>
                product.vendor?.slug && go(`/store/${product.vendor.slug}`)
              }
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
            >
              <Text style={styles.brand}>{product.vendor.name}</Text>
              {vendorInfo?.is_verified ? (
                <BadgeCheck size={14} color={colors.gold} />
              ) : null}
            </Touch>
          ) : null}
          {vendorInfo && (vendorInfo.is_founding || vendorInfo.is_trusted) ? (
            <View style={styles.badges}>
              {vendorInfo.is_founding ? (
                <Text style={styles.badge}>Founding boutique</Text>
              ) : null}
              {vendorInfo.is_trusted ? (
                <Text style={styles.badge}>Trusted partner</Text>
              ) : null}
            </View>
          ) : null}
          <Serif style={styles.name}>{product.name}</Serif>
          <RatingLine productId={product.id} />
          <View style={styles.priceRow}>
            <Text style={styles.price}>{formatINR(price)}</Text>
            {off ? (
              <>
                <Text style={styles.mrp}>
                  MRP {formatINR(product.compare_at_price)}
                </Text>
                <Text style={styles.off}>({off}% off)</Text>
              </>
            ) : null}
          </View>
          {sizeMadeToOrder && soldOutTerms && madeToOrderExtra > 0 ? (
            <Sans style={styles.tax}>
              + {formatINR(madeToOrderExtra)} Make to order charge
              {soldOutTerms.pct ? ` (${soldOutTerms.pct}%)` : ''} ={' '}
              <Text style={styles.customTotal}>{formatINR(piecePrice)}</Text>
            </Sans>
          ) : null}
          {customisationExtra > 0 ? (
            <Sans style={styles.tax}>
              + {formatINR(customisationExtra)} customisation
              {customisationSetup.customisation_pct
                ? ` (${customisationSetup.customisation_pct}%)`
                : ''}{' '}
              ={' '}
              <Text style={styles.customTotal}>
                {formatINR(piecePrice + customisationExtra)}
              </Text>
            </Sans>
          ) : null}
          {/* "EMI available" under the price (website bc2026e, client
              corrections Part 2, A4.1). */}
          <Sans style={styles.tax}>Inclusive of all taxes · EMI available</Sans>
          {/* Delivery is free on every piece: the website's Free Delivery
              badge under the price (FreeDeliveryBadge). */}
          <View style={styles.freeDelivery}>
            <Truck size={13} color={colors.success} strokeWidth={1.8} />
            <Text style={styles.freeDeliveryText}>Free Delivery</Text>
          </View>
          {soldOut ? <Text style={styles.soldOut}>Out of Stock</Text> : null}
          {(listingMadeToOrder || sizeMadeToOrder) && estimatedDays ? (
            <Text style={styles.madeToOrder}>{estimatedDays}</Text>
          ) : null}
          {!soldOut &&
          !listingMadeToOrder &&
          !sizeMadeToOrder &&
          stock > 0 &&
          stock <= 5 ? (
            <Text style={styles.low}>Only {stock} left</Text>
          ) : null}
        </View>

        {/* Colour */}
        {colours.length > 0 ? (
          <View style={styles.block}>
            <Eyebrow style={{ color: colors.foreground }}>
              Colour
              {color ? (
                <Text style={{ color: colors.mutedForeground }}>: {color}</Text>
              ) : null}
            </Eyebrow>
            {photoBoxes ? (
              <ColourBoxes
                options={colours}
                selected={color}
                thumbnails={thumbnails}
                swatches={swatches}
                unavailable={unavailableColours}
                onSelect={c => {
                  chooseColor(c);
                  setMissing(null);
                  setAdded(false);
                }}
              />
            ) : (
              <View style={styles.options}>
                {colours.map(c => (
                  <Touch
                    key={c}
                    haptic
                    onPress={() => {
                      chooseColor(c);
                      setMissing(null);
                      setAdded(false);
                    }}
                    style={[styles.option, color === c && styles.optionActive]}
                  >
                    <Text
                      style={[
                        styles.optionText,
                        color === c && { color: colors.primary },
                      ]}
                    >
                      {c}
                    </Text>
                  </Touch>
                ))}
              </View>
            )}
          </View>
        ) : null}

        {/* Size */}
        {sizes.length > 0 ? (
          <View style={styles.block}>
            <View style={styles.sizeHead}>
              <Eyebrow style={{ color: colors.foreground }}>
                Select size
              </Eyebrow>
              <SizeGuideLink
                categoryId={product.category_id}
                vendorId={product.vendor_id}
              />
            </View>
            <View style={styles.options}>
              {sizeOptions.map(sz => {
                const ok = sizeAvailable(sz);
                // A sold-out size is crossed out but can still be picked:
                // the page then says Out of Stock and offers "Notify me"
                // (website ProductDetail, on the live site).
                return (
                  <Touch
                    key={sz}
                    haptic
                    onPress={() => {
                      chooseSize(sz);
                      setMissing(null);
                      setAdded(false);
                    }}
                    style={[
                      styles.size,
                      size === sz && styles.optionActive,
                      !ok && size !== sz && { opacity: 0.45 },
                    ]}
                    accessibilityLabel={ok ? sz : `${sz}, out of stock`}
                    accessibilityState={{ selected: size === sz }}
                  >
                    <Text
                      style={[
                        styles.optionText,
                        size === sz && { color: colors.primary },
                        !ok && { textDecorationLine: 'line-through' },
                      ]}
                    >
                      {sz}
                    </Text>
                  </Touch>
                );
              })}
            </View>
            {madeToOrderNote}
          </View>
        ) : (
          <View style={[styles.block, styles.noTop]}>{madeToOrderNote}</View>
        )}
        {missing ? <Text style={styles.missing}>{missing}</Text> : null}

        {customisationSetup.customisable ? (
          <View style={styles.block}>
            <Customiser
              setup={customisationSetup}
              basePrice={price}
              value={customiser}
              onChange={setCustomiser}
            />
          </View>
        ) : null}

        {/* Quantity and wishlist, Buy now, then WhatsApp and Add to bag half
            and half, as on the website (client, 30 Dec 2026). */}
        <View
          style={[styles.block, styles.actions]}
          onLayout={e => {
            const { y, height } = e.nativeEvent.layout;
            actionsAt.current = { top: y, bottom: y + height };
            updateBar();
          }}
        >
          {quantityRow}
          <View style={styles.barRow}>{buyNowButton}</View>
          <View style={styles.barRow}>
            <Touch
              style={[styles.whatsApp, styles.flex1]}
              accessibilityRole="link"
              onPress={openStylist}
            >
              <WhatsAppIcon size={18} color={colors.white} />
              <Text style={[styles.whatsAppText, styles.flexShrink]}>
                Speak to a stylist
              </Text>
            </Touch>
            {soldOut ? null : (
              <Touch
                haptic
                style={[styles.addToBag, styles.flex1]}
                accessibilityRole="button"
                onPress={addToBag}
              >
                <Text style={styles.addToBagText}>
                  {added ? 'Go to bag' : 'Add to bag'}
                </Text>
              </Touch>
            )}
          </View>
        </View>

        {/* AllBoutiqs' Google rating (website stage e10ad3c, 9bd22fe): where
            the website has it, under the buttons. A tap scrolls down to the Google reviews.
            Hidden until there are Google reviews. */}
        <GoogleRatingBadge
          style={styles.googleBadge}
          onPress={() =>
            scroller.current?.scrollTo({ y: reviewsY.current, animated: true })
          }
        />

        {/* Delivery & services */}
        <View style={[styles.block, { gap: 14 }]}>
          <Info
            icon={<Truck size={18} color={colors.gold} strokeWidth={1.6} />}
            // The website's "Free Delivery - On all orders" (customers never
            // pay delivery; client, 10 Nov 2026), Made to Order too.
            text="Free Delivery · On all orders"
          />
          <Info
            icon={<RotateCcw size={18} color={colors.gold} strokeWidth={1.6} />}
            text={returnsTitle}
            sub={returnsText}
            // The policy under the returns line (website dcdebc0).
            link={{
              label: 'Return & Refund Policy',
              onPress: () => go(LEGAL_PATHS.returns),
            }}
          />
          {/* Cash on Delivery shows only when it's on (website 4448ae0, client
              16 Dec 2026): no "Not available" box. A size made to order is
              online only, which its own note above already says. */}
          {codAvailable && !sizeMadeToOrder ? (
            <Info
              icon={
                <Banknote size={18} color={colors.gold} strokeWidth={1.6} />
              }
              text="Cash on Delivery available"
              sub="+ COD fee 3% + GST"
            />
          ) : null}
          <Info
            icon={<Earth size={18} color={colors.gold} strokeWidth={1.6} />}
            text="Country of origin"
            sub={product.country_of_origin || 'India'}
          />
          <Info
            icon={
              <ShieldCheck size={18} color={colors.gold} strokeWidth={1.6} />
            }
            text="Quality-checked"
            sub="Checked by AllBoutiqs before it ships"
          />
        </View>

        {soldOut ? (
          <View style={styles.block}>
            <NotifyMe productId={product.id} />
          </View>
        ) : null}

        {product.vendor_id ? (
          <View style={styles.block}>
            <Eyebrow style={{ color: colors.foreground, marginBottom: 10 }}>
              Delivery date
            </Eyebrow>
            <DeliveryCheck
              vendorId={product.vendor_id}
              productId={product.id}
              soldOutMadeToOrder={madeToOrderQty > 0}
              customised={'choice' in customised && !!customised.choice}
            />
            <Sans style={styles.datesNote}>
              {listingMadeToOrder || sizeMadeToOrder
                ? 'Made for you after you order - this date includes making it and our quality check.'
                : 'This date includes our quality check before it ships to you.'}
            </Sans>
          </View>
        ) : null}

        {/* Details */}
        <View style={styles.block}>
          <Eyebrow style={{ color: colors.foreground, marginBottom: 10 }}>
            Product details
          </Eyebrow>
          {product.description ? (
            <Sans style={{ lineHeight: 22, color: colors.foreground }}>
              {product.description}
            </Sans>
          ) : null}
          {product.specifications?.map(sp => (
            <View key={sp.label} style={styles.spec}>
              <Text style={styles.specLabel}>{sp.label}</Text>
              <Text style={styles.specValue}>{sp.value}</Text>
            </View>
          ))}
          {/* The chosen size / colour's own stock, not the whole product's
              (website 7a1decb); made to order says when it ships. */}
          <View style={styles.spec}>
            <Text style={styles.specLabel}>Availability</Text>
            <Text style={styles.specValue}>
              {listingMadeToOrder
                ? estimatedDays
                  ? `${estimatedDays} to ship - made after you order`
                  : 'Made after you order'
                : sizeMadeToOrder
                ? `Sold out${size ? ` in size ${size}` : ''} - made for you${
                    estimatedDays
                      ? `, ${estimatedDays.toLowerCase()} to ship`
                      : ''
                  }`
                : stock > 0
                ? `In stock (${stock} available${
                    [size, color].some(Boolean)
                      ? ` in ${[size, color].filter(Boolean).join(' / ')}`
                      : ''
                  })${makesToOrder ? ' - more as Make to order' : ''}`
                : 'Out of stock'}
            </Text>
          </View>
          {/* As the website's Product details: the return rule and how
              it can be paid. */}
          {vendorInfo ? (
            <View style={styles.spec}>
              <Text style={styles.specLabel}>Returns</Text>
              <Text style={styles.specValue}>
                {returnsTitle} –{' '}
                {returnsText.charAt(0).toLowerCase() + returnsText.slice(1)}
              </Text>
            </View>
          ) : null}
          {codAvailable ? (
            <View style={styles.spec}>
              <Text style={styles.specLabel}>Payment</Text>
              <Text style={styles.specValue}>
                {sizeMadeToOrder
                  ? 'Online only for Make to order sizes'
                  : 'Cash on Delivery available'}
              </Text>
            </View>
          ) : null}
        </View>

        <View style={styles.block}>
          <Accordion title="Seller & product information">
            {/* The chosen colour / size's own SKU (client, 8 Dec 2026,
                website 80bc038). */}
            <InfoRow label="Product code">
              {variant?.sku || product.sku || product.id.slice(0, 8)}
            </InfoRow>
            <InfoRow label="MRP">
              {formatINR(product.compare_at_price ?? price)} inclusive of all
              taxes
            </InfoRow>
            <InfoRow label="Sold by">
              {vendorInfo?.name || 'AllBoutiqs'}
            </InfoRow>
            <InfoRow label="Marketed / manufactured by">
              {vendorInfo?.name || 'AllBoutiqs'}
              {vendorAddressLine(vendorInfo)
                ? `, ${vendorAddressLine(vendorInfo)}`
                : ''}
            </InfoRow>
            {product.net_quantity ? (
              <InfoRow label="Net quantity">{product.net_quantity}</InfoRow>
            ) : null}
            {product.country_of_origin ? (
              <InfoRow label="Country of origin">
                {product.country_of_origin}
              </InfoRow>
            ) : null}
            <InfoRow label="Customer care address">
              {[
                vendorAddressLine(vendorInfo),
                vendorInfo?.contact_email &&
                  `Email: ${vendorInfo.contact_email}`,
              ]
                .filter(Boolean)
                .join('. ') ||
                `${CONFIG.supportEmail} · ${CONFIG.supportPhone}`}
            </InfoRow>
            <InfoRow label="AllBoutiqs customer care">
              {CONFIG.supportEmail} · {CONFIG.supportPhone} · WhatsApp{' '}
              {CONFIG.whatsapp}
            </InfoRow>
            <InfoRow label="Commodity">
              {categories.find(c => c.id === product.category_id)?.name ||
                'Fashion'}
            </InfoRow>
          </Accordion>
        </View>

        {/* The boutique: its name, address and GSTIN (as on the website) */}
        {vendorInfo ? (
          <Touch
            style={[styles.block, styles.seller]}
            onPress={() => vendorInfo.slug && go(`/store/${vendorInfo.slug}`)}
            accessibilityRole="link"
            accessibilityLabel={`Sold by ${vendorInfo.name}`}
          >
            <View style={styles.sellerLogo}>
              {boutique?.logo_url ? (
                <Image
                  source={{ uri: sizedPhoto(boutique.logo_url, 720) }}
                  style={styles.sellerLogoImage}
                  resizeMode="cover"
                />
              ) : (
                <Serif style={styles.sellerInitial}>
                  {vendorInfo.name.charAt(0).toUpperCase()}
                </Serif>
              )}
            </View>
            <View style={styles.flex1}>
              <Eyebrow style={{ color: colors.mutedForeground }}>
                Sold by
              </Eyebrow>
              <Serif style={styles.sellerName}>{vendorInfo.name}</Serif>
              {boutique?.description ? (
                <Sans style={styles.sellerSmall} numberOfLines={2}>
                  {boutique.description}
                </Sans>
              ) : null}
              {vendorAddressLine(vendorInfo) ? (
                <Sans style={[styles.sellerSmall, styles.sellerAddress]}>
                  {vendorAddressLine(vendorInfo)}
                </Sans>
              ) : null}
              {vendorInfo.gst_number ? (
                <Sans style={styles.sellerSmall}>
                  GSTIN {vendorInfo.gst_number}
                </Sans>
              ) : null}
            </View>
            <ArrowRight size={16} color={colors.foreground} />
          </Touch>
        ) : null}

        <View style={styles.block}>
          <GrievanceOfficerNote />
        </View>

        {/* "Loved by our customers", as under the website's product details
            (stage c3d9187). */}
        <View onLayout={e => (reviewsY.current = e.nativeEvent.layout.y)}>
          <GoogleReviews />
        </View>

        <View style={styles.block}>
          <Reviews productId={product.id} />
        </View>

        <ProductRail
          eyebrowText={
            product.vendor?.name
              ? `More from ${product.vendor.name}`
              : undefined
          }
          title="From the"
          accent="same boutique"
          products={related?.fromBoutique ?? []}
          action={product.vendor?.slug ? 'Visit shop' : undefined}
          onAction={
            product.vendor?.slug
              ? () => go(`/store/${product.vendor!.slug}`)
              : undefined
          }
        />
        <ProductRail
          eyebrowText="You may also like"
          title="Similar"
          accent="pieces"
          products={related?.similar ?? []}
        />
        {/* As at the foot of the website's product page. */}
        <RecentlyViewedRail excludeId={product.id} />
      </ScrollView>

      {/* Chat + Buy now, while the buttons above are off screen */}
      {showBar ? (
        <View
          style={[
            styles.bar,
            styles.barRow,
            { paddingBottom: 10 + insets.bottom },
          ]}
        >
          <Touch
            style={styles.whatsApp}
            accessibilityRole="link"
            accessibilityLabel="Chat on WhatsApp: speak to a stylist"
            onPress={openStylist}
          >
            <WhatsAppIcon size={18} color={colors.white} />
            <Text style={styles.whatsAppText}>Chat</Text>
          </Touch>
          {buyNowButton}
        </View>
      ) : null}
      {viewer !== null ? (
        <PhotoViewer
          images={images}
          video={video}
          start={viewer}
          visible
          onClose={at => {
            // The gallery shows what was on screen last, as on the website.
            setViewer(null);
            setPhotoAt({ gallery: galleryKey, index: at });
            gallery.current?.scrollToOffset({
              offset: at * width,
              animated: false,
            });
          }}
        />
      ) : null}
      <Sheet
        visible={chooser}
        title={sizes.length ? 'Select size' : 'Select colour'}
        onClose={() => setChooser(false)}
      >
        {colours.length ? (
          <>
            <Text style={styles.chooserLabel}>Colour</Text>
            {photoBoxes ? (
              <ColourBoxes
                options={colours}
                selected={color}
                thumbnails={thumbnails}
                swatches={swatches}
                unavailable={unavailableColours}
                onSelect={c => {
                  chooseColor(c);
                  setMissing(null);
                }}
              />
            ) : (
              <View style={styles.chooserRow}>
                {colours.map(c => (
                  <Chip
                    key={c}
                    label={c}
                    active={color === c}
                    onPress={() => {
                      chooseColor(c);
                      setMissing(null);
                    }}
                  />
                ))}
              </View>
            )}
          </>
        ) : null}
        {sizes.length ? (
          <>
            <View style={styles.sizeHead}>
              <Text style={styles.chooserLabel}>Size</Text>
              <SizeGuideLink
                categoryId={product.category_id}
                vendorId={product.vendor_id}
              />
            </View>
            <View style={styles.chooserRow}>
              {sizeOptions.map(sz => {
                const ok = sizeAvailable(sz);
                return (
                  <Touch
                    key={sz}
                    haptic
                    disabled={!ok}
                    onPress={() => {
                      chooseSize(sz);
                      setMissing(null);
                    }}
                    style={[
                      styles.size,
                      size === sz && styles.optionActive,
                      !ok && { opacity: 0.4 },
                    ]}
                  >
                    <Text
                      style={[
                        styles.optionText,
                        size === sz && { color: colors.primary },
                      ]}
                    >
                      {sz}
                    </Text>
                  </Touch>
                );
              })}
            </View>
          </>
        ) : null}
        {missing ? <Text style={styles.chooserMissing}>{missing}</Text> : null}
        <Button
          label={chooserFor === 'buy' ? 'Buy now' : 'Add to bag'}
          onPress={chooserFor === 'buy' ? buyNow : addToBag}
          style={styles.chooserButton}
        />
      </Sheet>
    </View>
  );
}

// One line of the made-to-order note, with a bullet.
function Bullet({ children }: { children: React.ReactNode }) {
  return (
    <View style={styles.mtoLine}>
      <Text style={styles.mtoText}>•</Text>
      <Text style={[styles.mtoText, styles.flex1]}>{children}</Text>
    </View>
  );
}

function Info({
  icon,
  text,
  sub,
  link,
}: {
  icon: React.ReactNode;
  text: string;
  // A second, smaller line (as the website's service boxes).
  sub?: string;
  // A link under it (the returns line: Return & Refund Policy).
  link?: { label: string; onPress: () => void };
}) {
  return (
    <View style={[styles.info, sub || link ? styles.infoTop : null]}>
      {icon}
      <View style={styles.flex1}>
        <Sans style={{ color: colors.foreground }}>{text}</Sans>
        {sub ? <Sans style={styles.infoSub}>{sub}</Sans> : null}
        {link ? (
          <Text style={styles.infoLink} onPress={link.onPress}>
            {link.label}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  qtyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  qtyLabel: {
    fontFamily: fonts.sansMedium,
    fontSize: 12,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: colors.foreground,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  step: {
    width: 40,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  faint: { opacity: 0.3 },
  qty: {
    minWidth: 32,
    textAlign: 'center',
    fontFamily: fonts.sansMedium,
    fontSize: 14,
    color: colors.foreground,
  },
  flex1: { flex: 1 },
  noTop: { paddingTop: 0 },
  googleBadge: { marginHorizontal: 16, marginBottom: 8 },
  info: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  infoTop: { alignItems: 'flex-start' },
  seller: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  sellerAddress: { marginTop: 6 },
  sellerLogo: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: colors.goldSoft,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  sellerLogoImage: { width: '100%', height: '100%' },
  sellerInitial: { fontSize: 24, color: colors.primary },
  sellerName: { fontSize: 20, lineHeight: 25, marginTop: 4 },
  sellerSmall: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.mutedForeground,
    marginTop: 2,
  },
  datesNote: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.mutedForeground,
    marginTop: 10,
  },
  infoSub: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.mutedForeground,
    marginTop: 1,
  },
  infoLink: {
    fontFamily: fonts.sans,
    fontSize: 12,
    color: colors.primary,
    textDecorationLine: 'underline',
    marginTop: 4,
  },
  counter: {
    position: 'absolute',
    bottom: 12,
    left: 12,
    backgroundColor: 'rgba(252,251,248,0.9)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    fontFamily: fonts.sansMedium,
    fontSize: 12,
    color: colors.foreground,
  },
  share: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(252,251,248,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  block: {
    backgroundColor: colors.ivory,
    paddingHorizontal: 16,
    paddingVertical: 16,
    marginBottom: 8,
  },
  brand: {
    fontFamily: fonts.sansSemi,
    fontSize: 13,
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: colors.foreground,
  },
  name: { fontSize: 24, lineHeight: 30, marginTop: 4 },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
    marginTop: 10,
    flexWrap: 'wrap',
  },
  price: { fontFamily: fonts.sansSemi, fontSize: 20, color: colors.foreground },
  customTotal: { fontFamily: fonts.sansSemi, color: colors.foreground },
  mrp: {
    fontFamily: fonts.sans,
    fontSize: 14,
    color: colors.mutedForeground,
    textDecorationLine: 'line-through',
  },
  off: { fontFamily: fonts.sansMedium, fontSize: 14, color: colors.gold },
  tax: { fontSize: 12, color: colors.success, marginTop: 4 },
  badges: { flexDirection: 'row', gap: 6, marginTop: 6 },
  badge: {
    fontFamily: fonts.sansMedium,
    fontSize: 10,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: colors.gold,
    borderWidth: 1,
    borderColor: colors.goldSoft,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  madeToOrder: {
    fontFamily: fonts.sansMedium,
    color: colors.primary,
    marginTop: 8,
  },
  mtoNote: {
    marginTop: 16,
    borderWidth: 1,
    borderColor: colors.goldSoft,
    backgroundColor: colors.background,
    padding: 14,
    gap: 4,
  },
  mtoHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginBottom: 4,
  },
  mtoTitle: {
    flex: 1,
    fontFamily: fonts.sansMedium,
    fontSize: 14,
    lineHeight: 20,
    color: colors.foreground,
  },
  mtoLine: { flexDirection: 'row', gap: 6 },
  mtoText: {
    fontFamily: fonts.sans,
    fontSize: 12,
    lineHeight: 18,
    color: colors.mutedForeground,
  },
  mtoStrong: { fontFamily: fonts.sansSemi, color: colors.foreground },
  sizeHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  chooserLabel: {
    fontFamily: fonts.sansMedium,
    fontSize: 12,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: colors.foreground,
    marginTop: 12,
    marginBottom: 10,
  },
  chooserRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  chooserMissing: {
    fontFamily: fonts.sansMedium,
    color: colors.destructive,
    marginTop: 12,
  },
  chooserButton: { marginTop: 20 },
  wishBtn: {
    marginLeft: 'auto',
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  wishText: {
    fontFamily: fonts.sans,
    fontSize: 14,
    color: colors.foreground,
  },
  actions: { gap: 10 },
  barRow: { flexDirection: 'row', gap: 10 },
  flexBtn: { flex: 1, paddingHorizontal: 8 },
  whatsApp: {
    height: 50,
    paddingHorizontal: 10,
    minWidth: 104,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 2,
    backgroundColor: '#27A75B', // WhatsApp green, as on the website
  },
  whatsAppText: {
    fontFamily: fonts.sansSemi,
    fontSize: 11,
    letterSpacing: 0.8,
    textAlign: 'center',
    textTransform: 'uppercase',
    color: colors.white,
  },
  flexShrink: { flexShrink: 1 },
  addToBag: {
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: 2,
  },
  addToBagText: {
    fontFamily: fonts.sansMedium,
    fontSize: 12,
    letterSpacing: 2,
    textTransform: 'uppercase',
    color: colors.primary,
  },
  soldOut: {
    fontFamily: fonts.sansMedium,
    color: colors.destructive,
    marginTop: 8,
  },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 12 },
  option: {
    paddingHorizontal: 14,
    height: 40,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  size: {
    minWidth: 48,
    height: 48,
    paddingHorizontal: 10,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  optionActive: {
    borderColor: colors.primary,
    borderWidth: 1.5,
    backgroundColor: colors.accent,
  },
  optionText: {
    fontFamily: fonts.sansMedium,
    fontSize: 14,
    color: colors.foreground,
  },
  low: {
    fontFamily: fonts.sansMedium,
    color: colors.destructive,
    marginTop: 10,
    fontSize: 13,
  },
  missing: {
    fontFamily: fonts.sansMedium,
    color: colors.destructive,
    paddingHorizontal: 16,
    marginTop: -2,
    marginBottom: 10,
  },
  spec: {
    flexDirection: 'row',
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  freeDelivery: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
  },
  freeDeliveryText: {
    fontFamily: fonts.sansMedium,
    fontSize: 11,
    letterSpacing: 1.6,
    textTransform: 'uppercase',
    color: colors.success,
  },
  specLabel: {
    width: 130,
    fontFamily: fonts.sans,
    color: colors.mutedForeground,
    fontSize: 13,
  },
  specValue: {
    flex: 1,
    fontFamily: fonts.sans,
    color: colors.foreground,
    fontSize: 13,
  },
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    gap: 10,
    paddingHorizontal: 12,
    paddingTop: 10,
    backgroundColor: colors.ivory,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
});
