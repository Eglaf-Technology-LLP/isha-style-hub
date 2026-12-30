import { useRoute } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';
import {
  CalendarClock,
  Check,
  CreditCard,
  LogIn,
  Tag,
  Truck,
  Wallet as WalletIcon,
  X,
} from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/AppHeader';
import {
  CheckoutLineRules,
  CheckoutTermsNote,
} from '@/components/CheckoutNotes';
import { CustomisationDetails } from '@/components/Customiser';
import {
  DeliverTo,
  GuestDeliverTo,
  useDeliverTo,
  useDeliveryAddress,
  useGuestAddress,
} from '@/components/DeliverTo';
import { MadeToOrderLineNote } from '@/components/MadeToOrderNote';
import { Button, Eyebrow, Placeholder, Sans, Touch } from '@/components/ui';
import { useWallet } from '@/lib/account';
import { ADDRESS_LINE1_LOCKED, addressLine1Ok } from '@/lib/addressLine1';
import { useSession } from '@/lib/auth';
import {
  cartDeliveryDate,
  checkCoupon,
  checkPending,
  CodGroup,
  codGroups,
  codQuote,
  CodQuote,
  Coupon,
  emiOffered,
  emiText,
  listNames,
  MAX_ONLINE_PAYMENT_AMOUNT,
  MIN_ONLINE_PAYMENT_AMOUNT,
  LATE_PAYMENT_MESSAGE,
  NO_COD_QUOTE,
  PAYMENT_NOT_COMPLETED,
  payOnline,
  placeOrder,
  splitCoupon,
  useBuyNow,
  useCheckoutData,
  useEmiMethods,
  vendorGroups,
} from '@/lib/checkout';
import { customisationPrice } from '@/lib/customisation';
import { formatDateInWordsWithDay } from '@/lib/dates';
import { formatINR } from '@/lib/format';
import { useCategoryGstRules } from '@/lib/gst';
import {
  checkoutSession,
  endGuestSession,
  guestContactProblem,
  keepGuestPlaced,
  useGuestCheckout,
} from '@/lib/guestCheckout';
import { clearPending, readPending } from '@/lib/pendingPayment';
import { tap } from '@/lib/haptics';
import { metaInitiateCheckout } from '@/lib/metaEvents';
import { goodsSplitRows, splitGoods } from '@/lib/orderAmounts';
import { useReturnWindowHours } from '@/lib/settings';
import { groupKeyOf } from '@/lib/cartSplit';
import { CartItem, cartLineKey, useCart } from '@/lib/stores';
import { cartStockProblemText, useSyncCartPrices } from '@/lib/syncCartPrices';

// Under Pay while a size in the order is sold out (website 78c3db3).
const SOLD_OUT_IN_ORDER =
  'A size in your order is sold out – remove it, or go back to your bag to pick another size.';
import { toast } from '@/lib/toast';
import { useGo } from '@/navigation';
import { sizedPhoto } from '@/lib/photo';
import { colors, fonts } from '@/theme';

const round2 = (n: number) => Math.round(n * 100) / 100;

// Checkout - Bag > Address > Payment, the website's rules (src/lib/checkout.ts).
export default function CheckoutScreen() {
  const go = useGo();
  const qc = useQueryClient();
  const insets = useSafeAreaInsets();
  const buyNowMode =
    (useRoute().params as { buyNow?: string } | undefined)?.buyNow === '1';
  // One piece can be two lines: from stock and made to order (cartSplit.ts).
  const buyNowItems = useBuyNow(st => st.items);
  const clearBuyNow = useBuyNow(st => st.set);
  const cartItems = useCart(st => st.items);
  const clearCart = useCart(st => st.clear);
  const items = useMemo(
    () => (buyNowMode ? buyNowItems : cartItems),
    [buyNowMode, buyNowItems, cartItems],
  );
  // Meta InitiateCheckout, once per visit to checkout with something to buy
  // (the bag, or the Buy now piece) - website Checkout.
  const metaCheckoutSent = useRef(false);
  useEffect(() => {
    if (metaCheckoutSent.current || items.length === 0) return;
    metaCheckoutSent.current = true;
    metaInitiateCheckout(items);
  }, [items]);
  const user = useSession(st => st.user);
  // Not signed in: checkout without signing in, where the server takes it
  // (website, client 15 Dec 2026 point 1; src/lib/guestCheckout.ts). The
  // placed order goes to the account with this mobile number (else a
  // new one; never by email), without signing the shopper in. No saved
  // addresses and no wallet; the address is typed here.
  const guest = !user;
  const guestUserId = useSession(st => st.guestUserId);
  const { data: guestCheckout } = useGuestCheckout();
  const { address: savedAddress } = useDeliveryAddress();
  const guestAddress = useGuestAddress(st => st.address);
  const address = guest ? guestAddress : savedAddress;
  const openDeliver = useDeliverTo(st => st.open);
  // Locked until the delivery address line 1 is long enough for the courier
  // (an address saved before the rule can be shorter).
  const line1Locked = !!address && !addressLine1Ok(address.address_line_1);
  const { data, isLoading } = useCheckoutData(items);
  const { data: gstRules } = useCategoryGstRules();
  const { data: wallet } = useWallet();
  // Today's prices and stock for the bag's lines (not for Buy now), as the
  // bag does: made to order or back to stock, pieces no longer for sale
  // removed (website c9475fd, 968958f). A sold-out size the boutique doesn't
  // make to order blocks paying (website 78c3db3, client 28 Nov 2026).
  const { stockProblem, hasStockProblem } = useSyncCartPrices(!buyNowMode);
  const removeItem = useCart(st => st.removeItem);
  // The return window, for each line's rules (A23.2).
  const returnHours = useReturnWindowHours();

  const [email, setEmail] = useState(user?.email ?? '');
  const [notes, setNotes] = useState('');
  // The account's email once it has loaded (the shopper can change it).
  useEffect(() => {
    if (user?.email) setEmail(e => e || user.email!);
  }, [user?.email]);
  const [couponCode, setCouponCode] = useState('');
  const [coupon, setCoupon] = useState<Coupon | null>(null);
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponError, setCouponError] = useState<string | null>(null);
  // The wallet pays first, up to the whole order: on by default whenever
  // there's a balance; the shopper can switch it off (website Checkout, on
  // the live site).
  const [payFromWallet, setPayFromWallet] = useState(true);
  // "emi" is a Razorpay payment that opens straight to the EMI plans; the
  // order and payment still record it as "razorpay".
  const [method, setMethod] = useState<'razorpay' | 'cod' | 'emi'>('razorpay');
  const { data: emiMethods } = useEmiMethods();
  const [cod, setCod] = useState<CodQuote>(NO_COD_QUOTE);
  const [eta, setEta] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);

  // ---- totals (the same sums the database makes) ----
  const groups = useMemo(
    () => (data ? vendorGroups(items, data) : []),
    [items, data],
  );
  const subtotal = items.reduce(
    (s, i) => s + parseFloat(i.price.amount) * i.quantity,
    0,
  );
  const shipping = groups.reduce((s, g) => s + g.shippingCost, 0);
  const categoryOf = (productId: string) =>
    data?.products.get(productId)?.category_id ?? null;
  const split = coupon ? splitCoupon(coupon, items, categoryOf) : null;
  const discount = split?.total ?? 0;
  const goodsDue = round2(subtotal - discount + shipping);
  // Product value and GST on separate lines (website 2.9.2), and any
  // customisation charge on its own, before GST (website 87776a5). Prices
  // include GST; the GST is what the tax invoice will charge on each line
  // after its coupon share, to the paisa. Product value is the rest, so
  // product value + customisation + GST - coupon is exactly what the items
  // cost.
  const gstReady = !!gstRules && !!data;
  const goods = splitGoods(
    items.map(i => {
      const categoryId = categoryOf(i.productId);
      return {
        price: parseFloat(i.price.amount),
        quantity: i.quantity,
        discount: split?.perLine.get(cartLineKey(i)) ?? 0,
        customisation: customisationPrice(i.customisation),
        rule: categoryId ? gstRules?.get(categoryId) ?? null : null,
      };
    }),
  );
  // Cash on Delivery fee: 3% of each boutique part + 18% GST on it, quoted
  // by the server for this PIN code (see codQuote).
  const codFeeLabel = `Cash on Delivery fee${
    cod.pct != null ? ` (${cod.pct}% + GST)` : ''
  }`;
  const codFee = method === 'cod' && cod.status === 'ready' ? cod.amount : 0;
  const total = round2(goodsDue + codFee);
  const walletBalance = wallet?.balance ?? 0;
  const walletOn = payFromWallet && walletBalance > 0;
  const walletUse = walletOn ? Math.min(walletBalance, total) : 0;
  const payNow = round2(total - walletUse);
  const paidByWallet = walletUse > 0 && payNow <= 0;
  const belowOnlineMinimum = payNow > 0 && payNow < MIN_ONLINE_PAYMENT_AMOUNT;
  const aboveOnlineMaximum = payNow > MAX_ONLINE_PAYMENT_AMOUNT;
  const onlineUnavailable = belowOnlineMinimum || aboveOnlineMaximum;
  const onlineUnavailableText = belowOnlineMinimum
    ? `Not available below ${formatINR(MIN_ONLINE_PAYMENT_AMOUNT)}`
    : `Not available above ${formatINR(MAX_ONLINE_PAYMENT_AMOUNT)} per order`;
  const emiAvailable = emiOffered(emiMethods, payNow, onlineUnavailable);

  // COD only when every boutique and piece allows it and a courier collects
  // cash at this PIN (the website's rules). The wallet no longer hides it
  // (24 Nov 2026: every valid way to pay stays on screen); COD and the
  // wallet still don't mix, so picking COD switches the wallet off.
  const codOffVendors = groups.filter(
    g => g.vendorId && data?.vendors.get(g.vendorId)?.cod_enabled === false,
  );
  const codOffProducts = items.filter(
    i => data?.products.get(i.productId)?.cod_available === false,
  );
  // A sold-out size the boutique makes to order is paid online (the
  // database refuses it on Cash on Delivery too).
  const codOffMadeToOrder = [
    ...new Set(items.filter(i => i.soldOutTerms).map(i => i.productName)),
  ];
  const codOffForOrder =
    codOffVendors.length > 0 ||
    codOffProducts.length > 0 ||
    codOffMadeToOrder.length > 0 ||
    cod.status === 'unavailable';
  // Not signed in: Cash on Delivery as for signed-in customers, unless an
  // admin has switched it off for guests - then it needs a one-time code
  // sign-in, shown as a greyed-out option (website ef87773). Taken as on
  // until the setting has loaded, as the website does (the database checks
  // it again when the order is placed).
  const guestCodOff = guest && guestCheckout?.codEnabled === false;
  const codDisabled = codOffForOrder || guestCodOff;
  // A product whose listing has Cash on Delivery off, and a made-to-order
  // piece, get no line of their own (client, 7 Dec 2026; website 689763e,
  // 35a928c): the option just isn't there. Only when online payment is out
  // too does the customer get a plain "not available" line, so they know why
  // neither way works.
  const codReasons = [
    cod.status === 'unavailable' &&
      "Cash on Delivery isn't available for this PIN code",
    codOffVendors.length > 0 &&
      `${codOffVendors.map(g => g.vendorName ?? 'A boutique').join(', ')} ${
        codOffVendors.length > 1 ? "don't" : "doesn't"
      } offer Cash on Delivery`,
    // Only when online payment is out too (otherwise the greyed-out option
    // says it).
    guestCodOff &&
      !codOffForOrder &&
      onlineUnavailable &&
      'Cash on Delivery needs you to sign in with a one-time code',
  ].filter(Boolean);
  const codReason = !codDisabled
    ? null
    : codReasons.length > 0
    ? codReasons.join('. ') + '.'
    : onlineUnavailable
    ? "Cash on Delivery isn't available for this order."
    : null;

  useEffect(() => {
    if (codDisabled && method === 'cod') setMethod('razorpay');
  }, [codDisabled, method]);
  // Online payment not possible for this amount: Cash on Delivery instead -
  // not while the wallet is on (COD would switch it off; the customer
  // picks that themselves).
  useEffect(() => {
    if (onlineUnavailable && method !== 'cod' && !codDisabled && !walletOn)
      setMethod('cod');
  }, [onlineUnavailable, method, codDisabled, walletOn]);
  // EMI no longer offered (e.g. a discount took the total below the EMI
  // minimum): the regular online payment instead.
  useEffect(() => {
    if (method === 'emi' && !emiAvailable) setMethod('razorpay');
  }, [method, emiAvailable]);
  // The wallet was switched on with COD picked: the rest is paid online.
  useEffect(() => {
    if (walletOn && method === 'cod') setMethod('razorpay');
  }, [walletOn, method]);

  // ---- COD quote and delivery date for this PIN ----
  const pin = address?.pincode ?? '';
  // Customised pieces and sold-out sizes made to order take their extra days.
  const itemsKey = items
    .map(
      i =>
        `${i.productId}:${i.quantity}:${!!i.customisation}:${!!i.soldOutTerms}`,
    )
    .join(',');
  // One entry per boutique part, as a stable key for the quote below.
  const codGroupsKey = useMemo(
    () => JSON.stringify(codGroups(groups, split?.perLine ?? new Map())),
    [groups, split?.perLine],
  );
  useEffect(() => {
    const parts = JSON.parse(codGroupsKey) as CodGroup[];
    if (!/^[1-9]\d{5}$/.test(pin) || !parts.length) {
      setCod(NO_COD_QUOTE);
      return;
    }
    let alive = true;
    setCod(c => ({ ...c, status: 'loading' }));
    const t = setTimeout(async () => {
      const q = await codQuote(pin, goodsDue, parts);
      if (alive) setCod(q);
    }, 500);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [pin, codGroupsKey, goodsDue]);
  useEffect(() => {
    if (!/^\d{6}$/.test(pin) || !items.length) return setEta(null);
    let alive = true;
    cartDeliveryDate(pin, items).then(d => alive && setEta(d));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pin, itemsKey]);

  // ---- an online payment left open last time ----
  // A guest's checkout session stays on the phone while it pays, so this
  // works for them too.
  const buyerId = user?.id ?? guestUserId;
  // Asks the server how it ended, every 5 seconds for up to 3 minutes while
  // the bank is still confirming (website Checkout): paid -> the order is
  // placed; not paid -> the bag, as it was. Paying again is blocked
  // meanwhile.
  const [paymentCheck, setPaymentCheck] = useState<
    'checking' | 'processing' | null
  >(null);
  const stopWatch = useRef<(() => void) | null>(null);
  const watchPayment = async (buyer: string) => {
    stopWatch.current?.();
    if (!(await readPending(buyer))) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let tries = 0;
    stopWatch.current = () => {
      cancelled = true;
      clearTimeout(timer);
    };
    const check = async () => {
      setPaymentCheck(c => c ?? 'checking');
      // No answer is not a "no": try again.
      const r = await checkPending(buyer).catch(() => undefined);
      if (cancelled) return;
      if (r === null) return setPaymentCheck(null);
      if (r?.status === 'paid') {
        setPaymentCheck(null);
        return finish(
          r.orderId,
          'Payment successful!',
          r.buyNow,
          user ? undefined : { email: r.email, phone: r.phone },
        );
      }
      const unsure = !r || r.status === 'processing';
      if (unsure && ++tries < 36) {
        setPaymentCheck('processing');
        timer = setTimeout(check, 5000);
        return;
      }
      setPaymentCheck(null);
      if (unsure) {
        await clearPending();
        toast(
          "Your bank is still confirming the payment. If it goes through, we'll place the order and email you.",
          { important: true },
        );
      } else if (r?.status === 'refunded')
        toast(LATE_PAYMENT_MESSAGE, { important: true });
      else toast(PAYMENT_NOT_COMPLETED, { important: true });
    };
    check();
  };
  useEffect(() => {
    // Not while placing: a guest session made on Pay is this payment's own.
    if (!buyerId || placing) return;
    watchPayment(buyerId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buyerId]);
  useEffect(() => () => stopWatch.current?.(), []);

  // Leaving checkout ends a guest session that has no order to hand over
  // and no payment open (website GuestSessionCleanup).
  useEffect(
    () => () => {
      endGuestSession().catch(() => undefined);
    },
    [],
  );

  // guestContact: placed without signing in - what the order was placed
  // with, for the order-placed screen (and the guest session is kept until
  // the order is handed to the account).
  const finish = (
    orderId: string,
    message: string,
    wasBuyNow = buyNowMode,
    guestContact?: { email: string; phone: string },
  ) => {
    if (guestContact) keepGuestPlaced({ orderId, ...guestContact });
    if (wasBuyNow) clearBuyNow([]);
    else clearCart();
    qc.invalidateQueries({ queryKey: ['orders'] });
    qc.invalidateQueries({ queryKey: ['wallet'] });
    toast(message);
    go(`/order-placed/${orderId}`, { replace: true });
  };

  const applyCoupon = async () => {
    if (!couponCode.trim())
      return setCouponError('Please enter a discount code');
    setCouponBusy(true);
    setCouponError(null);
    const r = await checkCoupon(couponCode, items, categoryOf);
    setCouponBusy(false);
    if (r.error) return setCouponError(r.error);
    setCoupon(r.coupon);
    setCouponCode('');
    toast(`Discount "${r.coupon!.name}" applied!`);
  };

  const place = async () => {
    // The last payment is still being checked: never a second one.
    if (paymentCheck) return;
    // A server that doesn't take orders without sign-in: sign in first.
    if (guest && !guestCheckout?.available) return go('/signin');
    if (hasStockProblem) return toast(SOLD_OUT_IN_ORDER, { important: true });
    if (!address) {
      toast('Please add a delivery address', { important: true });
      return guest ? openDeliver('add') : undefined;
    }
    if (line1Locked) {
      toast(ADDRESS_LINE1_LOCKED, { important: true });
      return openDeliver('edit');
    }
    // Signed in after typing nothing here: the account's email.
    const mail = email.trim();
    if (!mail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail))
      return toast('Please enter a valid email for your order updates', {
        important: true,
      });
    // Not signed in: the account is found by this email and mobile number,
    // so both must be real.
    if (guest) {
      const problem = guestContactProblem(mail, address.phone);
      if (problem) {
        toast(problem, { important: true });
        return problem.includes('mobile') ? openDeliver('edit') : undefined;
      }
      if (method === 'cod' && !paidByWallet && guestCodOff)
        return toast(
          'Please sign in with a one-time code to pay by Cash on Delivery, or pay online.',
          { important: true },
        );
    }
    if (method === 'cod' && !paidByWallet && cod.status !== 'ready')
      return toast(
        cod.status === 'loading'
          ? 'Working out the Cash on Delivery fee - try again in a moment'
          : "Couldn't work out the Cash on Delivery fee for this PIN code. Check it, or pay online.",
        { important: true },
      );
    tap();
    setPlacing(true);
    // Signed in: their account. Not signed in: a guest checkout session for
    // this order (made now, or kept from a try a moment ago).
    const buyer = user
      ? { userId: user.id, error: null }
      : await checkoutSession();
    if (!buyer.userId) {
      setPlacing(false);
      return toast(
        buyer.error ?? "Couldn't start the checkout. Please try again.",
        { important: true },
      );
    }
    const guestContact = guest
      ? { email: mail, phone: address.phone }
      : undefined;
    const r = await placeOrder({
      items,
      address,
      email: mail,
      paymentMethod: method === 'cod' ? 'cod' : 'razorpay',
      coupon,
      couponPerLine: split?.perLine ?? new Map(),
      groups,
      totals: {
        subtotal,
        discount,
        shipping,
        codFee,
        total,
        walletUse,
        payNow,
      },
      deliveryEta: eta,
      notes,
      products: new Map(
        [...(data?.products.entries() ?? [])].map(([id, p]) => [id, p]),
      ),
      codAvailable: !codDisabled,
      buyerId: buyer.userId,
      guest,
    });
    if (r.kind === 'error') {
      setPlacing(false);
      if (r.walletChanged) qc.invalidateQueries({ queryKey: ['wallet'] });
      return toast(r.message, { important: true });
    }
    if (r.kind === 'placed')
      return finish(r.orderId, r.message, buyNowMode, guestContact);
    const outcome = await payOnline(
      r.orderId,
      r.razorpay,
      { name: address.full_name, email: mail, contact: address.phone },
      buyNowMode,
      buyer.userId,
      method === 'emi' ? emiMethods : null,
    );
    setPlacing(false);
    if (outcome === 'paid')
      return finish(r.orderId, 'Payment successful!', buyNowMode, guestContact);
    if (outcome === 'processing') {
      toast(
        "Your payment is still being confirmed by your bank. We'll place the order as soon as it goes through.",
        { important: true },
      );
      // Keep asking, and block paying again meanwhile.
      return watchPayment(buyer.userId);
    }
    if (outcome === 'refunded')
      return toast(LATE_PAYMENT_MESSAGE, { important: true });
    if (outcome === 'unverified')
      return toast(
        'Payment could not be verified. If you were charged, contact support with your order reference.',
        {
          important: true,
        },
      );
    toast(PAYMENT_NOT_COMPLETED, { important: true });
  };

  // Each piece's rules under it, before paying (website c63b3b7, A23.2):
  // from the product and its boutique's store-wide switches; a customised
  // piece isn't returnable (only if it arrives damaged or wrong).
  const lineRules = (i: CartItem) => {
    const product = data?.products.get(i.productId);
    if (!product) return null;
    const vendor = i.vendorId ? data?.vendors.get(i.vendorId) : undefined;
    return (
      <CheckoutLineRules
        item={i}
        rules={{
          madeToOrder: !!product.made_to_order,
          soldOutMadeToOrder: !!i.soldOutTerms,
          returnable:
            product.is_returnable !== false &&
            !i.customisation &&
            vendor?.returns_enabled !== false,
          returnHours,
        }}
      />
    );
  };

  if (!items.length) {
    return (
      <View style={styles.flex}>
        <AppHeader back title="Checkout" />
        <Sans style={styles.empty}>Nothing to check out.</Sans>
      </View>
    );
  }

  const ready = !!data && !isLoading;
  const actionLabel = placing
    ? 'Placing order...'
    : paidByWallet
    ? 'Place order (wallet)'
    : method === 'cod'
    ? 'Place order'
    : `Pay ${formatINR(payNow)}`;

  return (
    <KeyboardAvoidingView style={styles.flex} behavior="padding">
      <AppHeader back title="Checkout" />
      <View style={styles.steps}>
        {['Bag', 'Address', 'Payment'].map((s, i) => (
          <View key={s} style={styles.step}>
            <View style={[styles.stepDot, styles.stepDotOn]}>
              {i < 2 ? (
                <Check
                  size={11}
                  color={colors.primaryForeground}
                  strokeWidth={3}
                />
              ) : (
                <Text style={styles.stepNum}>3</Text>
              )}
            </View>
            <Text style={[styles.stepText, i === 2 && styles.stepTextOn]}>
              {s}
            </Text>
            {i < 2 ? <View style={styles.stepLine} /> : null}
          </View>
        ))}
      </View>
      <ScrollView
        // Room for the bottom bar: total + button, and the terms line (A23.1).
        contentContainerStyle={{ paddingBottom: 160 + insets.bottom }}
        keyboardShouldPersistTaps="handled"
      >
        {paymentCheck ? (
          <View style={styles.paymentCheck} accessibilityRole="alert">
            <ActivityIndicator size="small" color={colors.gold} />
            <Text style={styles.paymentCheckText}>
              {paymentCheck === 'checking'
                ? 'Checking your last payment...'
                : "Your bank is still confirming your last payment. This page will update by itself - please don't pay again."}
            </Text>
          </View>
        ) : null}
        {guest ? (
          <View style={[styles.block, styles.signInRow]}>
            <LogIn size={16} color={colors.gold} strokeWidth={1.5} />
            <Text style={styles.signInText}>
              Have an account?{' '}
              <Text
                style={styles.signInLink}
                onPress={() => go('/signin')}
                accessibilityRole="link"
              >
                Sign in
              </Text>
              <Text style={styles.muted}>
                {' '}
                for your saved addresses and wallet. Or just fill in your
                details below.
              </Text>
            </Text>
          </View>
        ) : null}

        {guest ? <GuestDeliverTo /> : <DeliverTo />}

        {/* Signed in too: the account's email to start with, and it can
            be changed for this order (website Checkout). */}
        <View style={styles.block}>
          <Eyebrow style={styles.head}>Email for order updates</Eyebrow>
          <TextInput
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="you@example.com"
            placeholderTextColor={colors.mutedForeground}
            style={styles.input}
          />
        </View>

        <View style={styles.block}>
          <Eyebrow style={styles.head}>
            {items.length} {items.length === 1 ? 'item' : 'items'}
          </Eyebrow>
          {buyNowMode && cartItems.length > 0 ? (
            <Sans style={styles.buyNowNote}>
              Buying only this item - the {cartItems.length} other{' '}
              {cartItems.length === 1 ? 'item' : 'items'} in your bag{' '}
              {cartItems.length === 1 ? 'stays' : 'stay'} saved for later.
            </Sans>
          ) : null}
          {items.map(i => {
            // Sold out in this size and not made to order: can't pay.
            const problem = stockProblem(i);
            return (
              <View key={cartLineKey(i)} style={styles.item}>
                <View style={styles.thumb}>
                  {i.productImage ? (
                    <Image
                      source={{ uri: sizedPhoto(i.productImage, 720) }}
                      style={StyleSheet.absoluteFill}
                      resizeMode="cover"
                    />
                  ) : (
                    <Placeholder label={i.productName.charAt(0)} />
                  )}
                </View>
                <View style={styles.flex1}>
                  <Text style={styles.itemName} numberOfLines={1}>
                    {i.productName}
                  </Text>
                  <Sans style={styles.small}>
                    {i.variantTitle !== 'Default' ? `${i.variantTitle} · ` : ''}
                    Qty {i.quantity}
                  </Sans>
                  <MadeToOrderLineNote
                    terms={i.soldOutTerms}
                    // The same piece's line from stock, when part of it is
                    // in stock (website f3a5785).
                    fromStock={items
                      .filter(
                        x => !x.soldOutTerms && groupKeyOf(x) === groupKeyOf(i),
                      )
                      .reduce((s, x) => s + x.quantity, 0)}
                    madeToOrder={i.quantity}
                  />
                  {problem ? (
                    <Text style={styles.stockProblem} accessibilityRole="alert">
                      {cartStockProblemText(i, problem)}{' '}
                      <Text
                        style={styles.lockedLink}
                        onPress={() => removeItem(cartLineKey(i))}
                      >
                        Remove
                      </Text>
                    </Text>
                  ) : null}
                  <CustomisationDetails customisation={i.customisation} />
                  {lineRules(i)}
                </View>
                <Text style={styles.itemPrice}>
                  {formatINR(parseFloat(i.price.amount) * i.quantity)}
                </Text>
              </View>
            );
          })}
          {eta ? (
            <View style={styles.eta}>
              <Truck size={15} color={colors.success} />
              <Sans style={styles.etaText}>
                Estimated delivery by {formatDateInWordsWithDay(eta)}
              </Sans>
            </View>
          ) : null}
        </View>

        <View style={styles.block}>
          {/* "Coupon code" - there are no gift cards (website d2f6850). */}
          <Eyebrow style={styles.head}>Coupon code</Eyebrow>
          {coupon ? (
            <View style={styles.applied}>
              <Tag size={15} color={colors.success} />
              <View style={styles.flex1}>
                <Text style={styles.appliedText}>
                  {coupon.code} ·{' '}
                  {coupon.discount_type === 'percentage'
                    ? `${coupon.discount_value}% off`
                    : `${formatINR(coupon.discount_value)} off`}
                </Text>
                {/* The bag changed and the coupon covers nothing now. */}
                {split && split.coveredCount === 0 ? (
                  <Sans style={styles.couponNone}>
                    {coupon.categoryNames?.length
                      ? `Only for ${listNames(
                          coupon.categoryNames,
                        )} - none in your order now.`
                      : 'Not for any item in your order now.'}
                  </Sans>
                ) : (
                  <Sans style={styles.couponSaved}>
                    You're saving {formatINR(discount)} on this order!
                    {coupon.categoryNames?.length
                      ? ` (on ${listNames(coupon.categoryNames)} only)`
                      : split && split.coveredCount < items.length
                      ? ` (on ${split.coveredCount} of ${items.length} items)`
                      : ''}
                  </Sans>
                )}
              </View>
              <Touch
                hitSlop={8}
                onPress={() => setCoupon(null)}
                accessibilityLabel="Remove coupon"
              >
                <X size={16} color={colors.mutedForeground} />
              </Touch>
            </View>
          ) : (
            <View style={styles.couponRow}>
              <TextInput
                value={couponCode}
                onChangeText={t => {
                  setCouponCode(t.toUpperCase());
                  setCouponError(null);
                }}
                autoCapitalize="characters"
                autoCorrect={false}
                placeholder="Enter coupon code"
                accessibilityLabel="Coupon code"
                placeholderTextColor={colors.mutedForeground}
                style={[styles.input, styles.flex1]}
                onSubmitEditing={applyCoupon}
              />
              <Touch
                style={styles.apply}
                onPress={applyCoupon}
                disabled={couponBusy}
              >
                <Text style={styles.applyText}>
                  {couponBusy ? '...' : 'Apply'}
                </Text>
              </Touch>
            </View>
          )}
          {couponError ? <Text style={styles.error}>{couponError}</Text> : null}
        </View>

        {walletBalance > 0 ? (
          <Touch
            style={[styles.block, styles.walletRow]}
            onPress={() => setPayFromWallet(v => !v)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: walletOn }}
          >
            <View style={[styles.box, walletOn && styles.boxOn]}>
              {walletOn ? (
                <Check
                  size={13}
                  color={colors.primaryForeground}
                  strokeWidth={3}
                />
              ) : null}
            </View>
            <WalletIcon size={17} color={colors.primary} strokeWidth={1.6} />
            <View style={styles.flex1}>
              <Text style={styles.walletText}>
                Use my wallet balance · {formatINR(walletBalance)} available
              </Text>
              <Sans style={styles.small}>
                {!walletOn
                  ? 'Your refund balance can pay for part of this order or all of it.'
                  : paidByWallet
                  ? `Your wallet covers this whole order - ${formatINR(
                      walletUse,
                    )} will be taken from it.`
                  : `${formatINR(
                      walletUse,
                    )} from your wallet - pay the remaining ${formatINR(
                      payNow,
                    )} online.`}
              </Sans>
            </View>
          </Touch>
        ) : null}

        {/* Every valid way to pay stays on screen, wallet or not. While the
            wallet pays the whole order none is picked; picking one pays the
            order that way instead and keeps the balance. COD never mixes
            with the wallet, so picking it switches the wallet off. */}
        <View style={styles.block}>
          <Eyebrow style={styles.head}>Payment</Eyebrow>
          {paidByWallet ? (
            <Sans style={styles.small}>
              Your wallet pays for this whole order. Or pay another way - pick
              one below and your wallet balance stays for later.
            </Sans>
          ) : null}
          {/* Cash on Delivery shows only where it can be used (the website
              hides it the same way). */}
          {!codDisabled ? (
            <PayOption
              on={!paidByWallet && method === 'cod'}
              onPress={() => {
                setPayFromWallet(false);
                setMethod('cod');
              }}
              icon={
                <Truck size={18} color={colors.foreground} strokeWidth={1.6} />
              }
              title="Cash on Delivery"
              note={
                (walletOn && !paidByWallet
                  ? "Pays the whole order - your wallet isn't used with Cash on Delivery · "
                  : '') +
                (cod.status === 'ready'
                  ? `Pay when your order arrives · COD fee ${formatINR(
                      cod.amount,
                    )}${cod.pct != null ? ` (${cod.pct}% + GST)` : ''}`
                  : cod.status === 'loading'
                  ? 'Pay when your order arrives · working out the COD fee...'
                  : cod.status === 'error'
                  ? "Pay when your order arrives · couldn't work out the COD fee - check the PIN code"
                  : 'Pay when your order arrives · the COD fee shows once you enter your PIN code')
              }
            />
          ) : null}
          {/* Not signed in, Cash on Delivery switched off for guests: shown
              greyed out, with the way to it (website ef87773). */}
          {guestCodOff && !codOffForOrder && !onlineUnavailable ? (
            <PayOption
              on={false}
              disabled
              onPress={() => undefined}
              icon={
                <Truck size={18} color={colors.foreground} strokeWidth={1.6} />
              }
              title="Cash on Delivery"
              note="Sign in with a one-time code to pay by Cash on Delivery."
              extra={
                <Touch
                  hitSlop={8}
                  onPress={() => go('/signin')}
                  accessibilityRole="link"
                >
                  <Text style={styles.signInLink}>Sign in</Text>
                </Touch>
              }
            />
          ) : null}
          {codReason ? (
            <Sans style={styles.small}>
              {codReason}
              {onlineUnavailable ? '' : ' Please pay online.'}
            </Sans>
          ) : null}
          {codDisabled && onlineUnavailable ? (
            <Text style={styles.error}>
              {belowOnlineMinimum
                ? `This order is also below the ${formatINR(
                    MIN_ONLINE_PAYMENT_AMOUNT,
                  )} minimum for online payment - add another item to check out.`
                : `This order is also above the ${formatINR(
                    MAX_ONLINE_PAYMENT_AMOUNT,
                  )} limit for one online payment - remove an item and place it as a separate order.`}
            </Text>
          ) : null}
          {aboveOnlineMaximum && !codDisabled ? (
            <Sans style={styles.small}>
              Online payment is limited to{' '}
              {formatINR(MAX_ONLINE_PAYMENT_AMOUNT)} per order. Pay by Cash on
              Delivery, or split the cart into smaller orders.
            </Sans>
          ) : null}
          <PayOption
            on={!paidByWallet && method === 'razorpay'}
            disabled={onlineUnavailable}
            onPress={() => {
              if (paidByWallet) setPayFromWallet(false);
              setMethod('razorpay');
            }}
            icon={
              <CreditCard
                size={18}
                color={colors.foreground}
                strokeWidth={1.6}
              />
            }
            title="Pay online"
            note={
              onlineUnavailable
                ? `${onlineUnavailableText}${
                    codDisabled ? '' : ' - use Cash on Delivery'
                  }`
                : 'Card, UPI or netbanking - pick your method at checkout'
            }
          />
          {emiAvailable && emiMethods ? (
            <PayOption
              on={!paidByWallet && method === 'emi'}
              onPress={() => {
                if (paidByWallet) setPayFromWallet(false);
                setMethod('emi');
              }}
              icon={
                <CalendarClock
                  size={18}
                  color={colors.foreground}
                  strokeWidth={1.6}
                />
              }
              title="Pay in EMI"
              note={emiText(emiMethods)}
            />
          ) : null}
        </View>

        <View style={styles.block}>
          <Eyebrow style={styles.head}>Order notes (optional)</Eyebrow>
          <TextInput
            value={notes}
            onChangeText={setNotes}
            multiline
            maxLength={500}
            placeholder="Any special instructions for your order..."
            placeholderTextColor={colors.mutedForeground}
            style={[styles.input, styles.notes]}
          />
        </View>

        <View style={styles.block}>
          <Eyebrow style={styles.head}>Price details</Eyebrow>
          {!ready ? <ActivityIndicator color={colors.primary} /> : null}
          {goodsSplitRows(goods).map(([label, amount]) => (
            <Row
              key={label}
              label={label}
              value={gstReady ? formatINR(amount) : '…'}
            />
          ))}
          {/* Free delivery is one line, not one per boutique. */}
          {groups.every(g => g.shippingCost === 0) ? (
            <Row label="Delivery" value="Free Delivery" good />
          ) : (
            groups.map(g => (
              <Row
                key={g.vendorId ?? 'platform'}
                label={`Shipping${g.vendorName ? ` — ${g.vendorName}` : ''}`}
                value={
                  g.shippingCost > 0
                    ? formatINR(g.shippingCost)
                    : 'Free Delivery'
                }
                good={g.shippingCost === 0}
              />
            ))
          )}
          {codFee > 0 ? (
            <Row
              label={codFeeLabel}
              sub={
                cod.gst > 0
                  ? `${formatINR(cod.fee)} + ${formatINR(cod.gst)} GST`
                  : undefined
              }
              value={formatINR(codFee)}
            />
          ) : null}
          {coupon ? (
            <Row
              label={`Coupon (${coupon.code})`}
              value={`- ${formatINR(discount)}`}
              good
            />
          ) : null}
          <View style={styles.rule} />
          <Row label="Total" value={formatINR(total)} strong />
          {walletUse > 0 ? (
            <>
              <Row
                label="Paid from your wallet"
                value={`- ${formatINR(walletUse)}`}
                good
              />
              <Row label="To pay" value={formatINR(payNow)} strong />
            </>
          ) : null}
          <Sans style={styles.small}>
            Prices include GST. The final amount is confirmed when the order is
            placed.
          </Sans>
        </View>

        {/* What the customer agrees to and the cancellation rule, above the
            Pay / Place order button (website bc2026e, 9e42410). */}
        <View style={styles.block}>
          <CheckoutTermsNote />
        </View>
      </ScrollView>

      <View style={[styles.bar, { paddingBottom: 10 + insets.bottom }]}>
        {line1Locked ? (
          <Touch
            style={styles.lockedRow}
            onPress={() => openDeliver('edit')}
            accessibilityRole="button"
          >
            <Text style={styles.locked}>
              {ADDRESS_LINE1_LOCKED} (Delivery address){' '}
              <Text style={styles.lockedLink}>Edit address</Text>
            </Text>
          </Touch>
        ) : null}
        {hasStockProblem ? (
          <Text style={[styles.locked, styles.lockedRow]}>
            {SOLD_OUT_IN_ORDER}
          </Text>
        ) : null}
        <View style={styles.barTerms}>
          <CheckoutTermsNote compact />
        </View>
        <View>
          <Text style={styles.barTotal}>{formatINR(payNow)}</Text>
          <Sans style={styles.small}>
            {method === 'cod' && !paidByWallet ? 'Pay on delivery' : 'Total'}
          </Sans>
          {/* Only when delivery is charged (Admin), one boutique. */}
          {groups.length === 1 &&
          groups[0].shippingCost > 0 &&
          groups[0].freeThreshold != null ? (
            <Sans style={styles.small}>
              Add {formatINR(groups[0].freeThreshold - groups[0].subtotal)} more
              for Free Delivery
            </Sans>
          ) : null}
        </View>
        <Button
          label={actionLabel}
          onPress={place}
          disabled={
            placing ||
            paymentCheck !== null ||
            !ready ||
            !address ||
            line1Locked ||
            hasStockProblem
          }
          style={styles.flex1}
        />
      </View>
    </KeyboardAvoidingView>
  );
}

function PayOption({
  on,
  disabled,
  onPress,
  icon,
  title,
  note,
  extra,
}: {
  on: boolean;
  disabled?: boolean;
  onPress: () => void;
  icon: React.ReactNode;
  title: string;
  note: string;
  // At the end of the row, not greyed out with it (a "Sign in" link).
  extra?: React.ReactNode;
}) {
  return (
    <Touch
      disabled={disabled}
      onPress={onPress}
      style={[styles.pay, on && !disabled && styles.payOn]}
      accessibilityRole="radio"
      accessibilityState={{ checked: on, disabled: !!disabled }}
    >
      <View style={[styles.payInner, disabled && styles.dim]}>
        <View style={[styles.radio, on && !disabled && styles.radioOn]}>
          {on && !disabled ? <View style={styles.radioDot} /> : null}
        </View>
        {icon}
        <View style={styles.flex1}>
          <Text style={styles.payTitle}>{title}</Text>
          <Sans style={styles.small}>{note}</Sans>
        </View>
      </View>
      {extra}
    </Touch>
  );
}

function Row({
  label,
  sub,
  value,
  strong,
  good,
}: {
  label: string;
  // A smaller line under the label ("₹30 + ₹5.40 GST").
  sub?: string;
  value: string;
  strong?: boolean;
  good?: boolean;
}) {
  return (
    <View style={styles.row}>
      <View style={styles.flex1}>
        <Sans style={strong ? styles.strong : undefined}>{label}</Sans>
        {sub ? <Sans style={styles.small}>{sub}</Sans> : null}
      </View>
      <Sans style={[strong && styles.strong, good && styles.good]}>
        {value}
      </Sans>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.background },
  flex1: { flex: 1 },
  empty: { textAlign: 'center', marginTop: 48, color: colors.mutedForeground },
  steps: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    backgroundColor: colors.ivory,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  step: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stepDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.muted,
  },
  stepDotOn: { backgroundColor: colors.primary },
  stepNum: {
    fontFamily: fonts.sansSemi,
    fontSize: 10,
    color: colors.primaryForeground,
  },
  stepText: {
    fontFamily: fonts.sansMedium,
    fontSize: 11,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: colors.mutedForeground,
  },
  stepTextOn: { color: colors.primary },
  stepLine: {
    width: 22,
    height: 1,
    backgroundColor: colors.gold,
    marginLeft: 4,
  },
  block: { backgroundColor: colors.ivory, padding: 16, marginBottom: 8 },
  head: { color: colors.foreground, marginBottom: 10 },
  paymentCheck: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    margin: 16,
    marginBottom: 0,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.gold,
    backgroundColor: colors.ivory,
  },
  paymentCheckText: {
    flex: 1,
    fontFamily: fonts.sans,
    fontSize: 13,
    lineHeight: 19,
    color: colors.foreground,
  },
  notes: {
    height: 84,
    paddingTop: 10,
    textAlignVertical: 'top',
  },
  input: {
    height: 46,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    paddingHorizontal: 12,
    fontFamily: fonts.sans,
    fontSize: 15,
    color: colors.foreground,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 6,
  },
  thumb: {
    width: 48,
    height: 64,
    overflow: 'hidden',
    backgroundColor: colors.background,
  },
  itemName: {
    fontFamily: fonts.sansMedium,
    fontSize: 14,
    color: colors.foreground,
  },
  itemPrice: {
    fontFamily: fonts.sansSemi,
    fontSize: 14,
    color: colors.foreground,
  },
  small: {
    fontSize: 12,
    color: colors.mutedForeground,
    marginTop: 2,
    lineHeight: 18,
  },
  eta: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  etaText: { fontSize: 13, color: colors.success },
  couponRow: { flexDirection: 'row', gap: 8 },
  apply: {
    height: 46,
    paddingHorizontal: 16,
    justifyContent: 'center',
    backgroundColor: colors.ink,
  },
  applyText: {
    fontFamily: fonts.sansMedium,
    fontSize: 12,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    color: colors.ivory,
  },
  applied: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    backgroundColor: '#E7F0E9',
  },
  couponNone: {
    fontSize: 12,
    color: colors.destructive,
    marginTop: 2,
  },
  couponSaved: {
    fontSize: 12,
    color: colors.success,
    marginTop: 2,
  },
  buyNowNote: {
    fontSize: 12,
    color: colors.mutedForeground,
    borderWidth: 1,
    borderColor: colors.gold,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginBottom: 10,
  },
  appliedText: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: colors.success,
  },
  error: {
    fontFamily: fonts.sansMedium,
    color: colors.destructive,
    marginTop: 8,
  },
  walletRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  signInRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  signInText: {
    flex: 1,
    fontFamily: fonts.sans,
    fontSize: 13,
    lineHeight: 20,
    color: colors.foreground,
  },
  signInLink: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: colors.primary,
    textDecorationLine: 'underline',
  },
  muted: { color: colors.mutedForeground },
  walletText: {
    fontFamily: fonts.sansMedium,
    fontSize: 14,
    color: colors.foreground,
  },
  box: {
    width: 18,
    height: 18,
    borderWidth: 1.5,
    borderColor: colors.foreground,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  pay: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 8,
  },
  payOn: { borderColor: colors.primary, backgroundColor: colors.accent },
  payInner: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  dim: { opacity: 0.5 },
  payTitle: {
    fontFamily: fonts.sansMedium,
    fontSize: 14,
    color: colors.foreground,
  },
  radio: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: colors.foreground,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: { borderColor: colors.primary },
  radioDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: colors.primary,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 3,
  },
  strong: { fontFamily: fonts.sansSemi, color: colors.foreground },
  good: { color: colors.success },
  rule: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
    marginVertical: 8,
  },
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 16,
    paddingTop: 10,
    backgroundColor: colors.ivory,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  lockedRow: { width: '100%' },
  barTerms: { width: '100%' },
  locked: {
    fontFamily: fonts.sans,
    fontSize: 12,
    color: colors.destructive,
  },
  lockedLink: { fontFamily: fonts.sansMedium, textDecorationLine: 'underline' },
  stockProblem: {
    fontFamily: fonts.sansMedium,
    fontSize: 12,
    lineHeight: 17,
    color: colors.destructive,
    marginTop: 4,
  },
  barTotal: {
    fontFamily: fonts.sansSemi,
    fontSize: 18,
    color: colors.foreground,
  },
});
