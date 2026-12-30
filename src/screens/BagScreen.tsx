import { useIsFocused } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Image } from 'react-native';
import { useGo } from '@/navigation';
import {
  Check,
  ChevronDown,
  Lock,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Truck,
} from 'lucide-react-native';
import { FlatList, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/AppHeader';
import { CustomisationDetails } from '@/components/Customiser';
import { Sheet } from '@/components/Listing';
import { MadeToOrderLineNote } from '@/components/MadeToOrderNote';
import { Button, Placeholder, Sans, Serif, Touch } from '@/components/ui';
import { useSession } from '@/lib/auth';
import {
  DeliverTo,
  useDeliverTo,
  useDeliveryAddress,
  useGuestAddress,
} from '@/components/DeliverTo';
import {
  lineAsSize,
  lineSize,
  SizeChoice,
  sizeChoices,
  useCartVariants,
} from '@/lib/cartVariants';
import {
  asStockLine,
  CartGroup,
  groupCart,
  groupKeyOf,
  groupLimit,
  groupLines,
  groupQuantity,
  replaceGroupLines,
} from '@/lib/cartSplit';
import { useCategories } from '@/lib/catalog';
import { cartDeliveryDate } from '@/lib/checkout';
import { formatDateInWordsWithDay } from '@/lib/dates';
import { formatINR } from '@/lib/format';
import { guestCheckoutQuery, useGuestCheckout } from '@/lib/guestCheckout';
import {
  NO_SOLD_OUT_SETUP,
  soldOutTermsFor,
  takesSoldOutOrders,
} from '@/lib/soldOutMadeToOrder';
import { CartItem, cartCount, cartTotal, useCart } from '@/lib/stores';
import { cartStockProblemText, useSyncCartPrices } from '@/lib/syncCartPrices';
import { toast } from '@/lib/toast';
import { sizedPhoto } from '@/lib/photo';
import { colors, fonts } from '@/theme';

export default function Bag() {
  const go = useGo();
  const insets = useSafeAreaInsets();
  const { items, replaceItems } = useCart();
  const { data: categories = [] } = useCategories();
  const count = cartCount(items);
  const total = cartTotal(items);
  // Opening the bag pulls today's prices and stock: lines turn made to
  // order (or back to stock), pieces no longer for sale leave the bag
  // (website c9475fd, 968958f). Only while the bag is on screen - checkout
  // does the same for itself. A sold-out size the boutique doesn't make to
  // order blocks Place order (website 78c3db3).
  // Each piece is one row: its pieces from stock and, when the boutique
  // makes the rest to order, those too (cartSplit.ts, website f3a5785). +
  // stops at the stock, or at the stock + 10 made to order.
  const focused = useIsFocused();
  const { stockProblem, hasStockProblem, limitFor, setGroupQuantity } =
    useSyncCartPrices(focused);
  const groups = groupCart(items);
  // Each piece's sizes (to change a line's size here), its SKU and which
  // products make a sold-out size to order.
  const { data: pieces } = useCartVariants(items.map(i => i.productId));
  const [sizeSheet, setSizeSheet] = useState<{
    group: CartGroup;
    item: CartItem;
    choices: SizeChoice[];
  } | null>(null);

  // The whole piece (its stock and made-to-order pieces) moves to the new
  // size, split again on that size's stock.
  const changeSize = (group: CartGroup, item: CartItem, choice: SizeChoice) => {
    setSizeSheet(null);
    const size = choice.size;
    if ((choice.soldOut && !choice.madeToOrder) || size === lineSize(item))
      return;
    const setup =
      pieces?.soldOutSetups.get(item.productId) ?? NO_SOLD_OUT_SETUP;
    // A Made to Order listing: one line, up to 10, no stock (website 2cb9f55).
    const listing = !!pieces?.listings.has(item.productId);
    // A customised piece keeps its own id; a plain one is keyed by its size.
    const customised = group.key !== item.variantId;
    const newKey = customised ? group.key : choice.variant.id;
    const stockLine = asStockLine(item, group.key);
    const moved = asStockLine(
      {
        ...stockLine,
        ...lineAsSize(stockLine, { ...choice, madeToOrder: false }, setup),
      },
      newKey,
    );
    const base = Number(moved.basePrice ?? moved.price.amount);
    const terms = takesSoldOutOrders(setup)
      ? soldOutTermsFor(setup, base)
      : null;
    // A plain piece joins the same size already in the bag.
    const joining = !customised ? groupQuantity(items, newKey) : 0;
    const stock = Math.max(0, choice.variant.stock);
    const wanted = group.quantity + joining;
    const quantity =
      listing || terms
        ? Math.min(
            wanted,
            groupLimit({
              available: stock,
              takesMadeToOrder: !!terms,
              listingMadeToOrder: listing,
            }),
          )
        : Math.max(1, Math.min(wanted, stock));
    const lines = groupLines(moved, quantity, {
      available: stock,
      terms,
      listingMadeToOrder: listing,
    });
    const without = joining
      ? items.filter(i => groupKeyOf(i) !== newKey)
      : items;
    replaceItems(replaceGroupLines(without, group.key, lines));
    const made = lines.find(l => l.soldOutTerms)?.quantity ?? 0;
    toast(
      made > 0
        ? `Size changed to ${size} - ${
            quantity - made > 0
              ? `${quantity - made} from stock, ${made} make to order`
              : 'make to order'
          }. Check the extra charge and delivery time below.`
        : wanted > quantity
        ? `Size changed to ${size}. Only ${quantity} left in this size, so the quantity is now ${quantity}.`
        : joining
        ? `Size changed to ${size} and added to the ${size} already in your cart`
        : `Size changed to ${size}`,
    );
  };

  const signedIn = useSession(st => st.status === 'signed-in');
  const { address, loading: addressLoading } = useDeliveryAddress();
  const openDeliver = useDeliverTo(st => st.open);
  const qc = useQueryClient();
  // Checkout without signing in, where the server takes it (website, client
  // 15 Dec 2026 point 1).
  const { data: guestCheckout } = useGuestCheckout();
  const guestAddress = useGuestAddress(st => st.address);
  // Signed out: checkout without signing in (the address is typed there),
  // or sign in first on a server without it. Signed in with no address:
  // add one right here. Then checkout.
  const checkout = async () => {
    if (hasStockProblem) return;
    if (!signedIn) {
      const support =
        guestCheckout ??
        (await qc.fetchQuery(guestCheckoutQuery).catch(() => null));
      return go(support?.available ? '/checkout' : '/signin');
    }
    if (!address && !addressLoading) return openDeliver('add');
    go('/checkout');
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <AppHeader back title={`Bag${count ? ` (${count})` : ''}`} />
      {items.length === 0 ? (
        <View style={styles.empty}>
          <View style={styles.emptyIcon}>
            <ShoppingBag size={30} color={colors.gold} strokeWidth={1.4} />
          </View>
          <Serif style={{ fontSize: 24, marginTop: 20 }}>
            Your bag is empty
          </Serif>
          <Sans
            style={{
              color: colors.mutedForeground,
              marginTop: 8,
              textAlign: 'center',
            }}
          >
            Discover pieces from India's finest boutiques.
          </Sans>
          {/* A few categories to start from (website CartDrawer). */}
          <View style={styles.emptyLinks}>
            {categories.slice(0, 4).map(c => (
              <Touch
                key={c.id}
                style={styles.emptyLink}
                onPress={() => go(`/category/${c.slug}`, { replace: true })}
                accessibilityRole="link"
              >
                <Text style={styles.emptyLinkText}>{c.name}</Text>
              </Touch>
            ))}
          </View>
          <Button
            label="Start shopping"
            onPress={() => go('/category/all', { replace: true })}
            style={{ marginTop: 24, alignSelf: 'stretch' }}
          />
        </View>
      ) : (
        <>
          <FlatList
            data={groups}
            ListHeaderComponent={
              <>
                {signedIn ? (
                  <DeliverTo />
                ) : (
                  <Touch
                    style={styles.signinStrip}
                    onPress={() => go('/signin')}
                  >
                    <Text style={styles.signinText}>
                      {guestCheckout?.available
                        ? 'Have an account? Sign in for your saved addresses'
                        : "Sign in to choose where it's delivered"}
                    </Text>
                  </Touch>
                )}
                <DeliveryDate
                  items={items}
                  pincode={
                    signedIn
                      ? address?.pincode ?? null
                      : guestAddress?.pincode ?? null
                  }
                />
              </>
            }
            keyExtractor={group => group.key}
            contentContainerStyle={{
              paddingVertical: 8,
              paddingBottom: 200 + insets.bottom,
            }}
            renderItem={({ item: group }) => {
              // The piece's line from stock (or its made-to-order line, when
              // none is in stock).
              const item =
                group.lines.find(l => !l.soldOutTerms) ?? group.lines[0];
              const limit = limitFor(item);
              const atLimit = limit != null && group.quantity >= limit.max;
              const groupTotal = group.lines.reduce(
                (s, l) => s + Number(l.price.amount) * l.quantity,
                0,
              );
              const choices = sizeChoices(
                item,
                pieces?.variants.get(item.productId),
                pieces?.soldOutSetups.get(item.productId),
                pieces?.listings.has(item.productId),
              );
              const sku = item.sku || pieces?.skus.get(item.productId);
              // Size (a picker when the piece comes in other sizes in this
              // colour), colour if any, customisation Yes / No and the
              // boutique's SKU.
              const details = [
                ...item.selectedOptions
                  .filter(o => !(choices && o.name.toLowerCase() === 'size'))
                  .map(o => `${o.name}: ${o.value}`),
                `Customisation: ${item.customisation ? 'Yes' : 'No'}`,
                ...(sku ? [`SKU: ${sku}`] : []),
              ].join(' · ');
              // Sold out in this size and not made to order: can't check out.
              const problem =
                group.lines.map(stockProblem).find(p => p) ?? null;
              return (
                <View style={styles.line}>
                  <Touch
                    onPress={() => go(`/product/${item.productId}`)}
                    style={styles.thumb}
                  >
                    {item.productImage ? (
                      <Image
                        source={{ uri: sizedPhoto(item.productImage, 720) }}
                        style={StyleSheet.absoluteFill}
                        resizeMode="cover"
                      />
                    ) : (
                      <Placeholder label={item.productName.charAt(0)} />
                    )}
                  </Touch>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name} numberOfLines={2}>
                      {item.productName}
                    </Text>
                    {choices ? (
                      <View style={styles.sizeRow}>
                        <Text style={styles.variant}>Size</Text>
                        <Touch
                          style={styles.sizePick}
                          onPress={() => setSizeSheet({ group, item, choices })}
                          accessibilityRole="button"
                          accessibilityLabel={`Size of ${
                            item.productName
                          }: ${lineSize(item)}. Change`}
                        >
                          <Text style={styles.sizeText}>{lineSize(item)}</Text>
                          <ChevronDown size={14} color={colors.foreground} />
                        </Touch>
                      </View>
                    ) : null}
                    {details ? (
                      <Text style={styles.variant}>{details}</Text>
                    ) : null}
                    {group.madeToOrder > 0 ? (
                      <MadeToOrderLineNote
                        terms={group.terms}
                        fromStock={group.fromStock}
                        madeToOrder={group.madeToOrder}
                      />
                    ) : null}
                    {problem ? (
                      <Text
                        style={styles.stockProblem}
                        accessibilityRole="alert"
                      >
                        {cartStockProblemText(item, problem)}
                      </Text>
                    ) : null}
                    <CustomisationDetails customisation={item.customisation} />
                    <Text style={styles.price}>{formatINR(groupTotal)}</Text>
                    <View style={styles.qtyRow}>
                      <View style={styles.stepper}>
                        <Touch
                          haptic
                          hitSlop={6}
                          style={styles.step}
                          onPress={() =>
                            setGroupQuantity(group.key, group.quantity - 1)
                          }
                          accessibilityLabel="Fewer"
                        >
                          <Minus size={15} color={colors.foreground} />
                        </Touch>
                        <Text style={styles.qty}>{group.quantity}</Text>
                        <Touch
                          haptic
                          hitSlop={6}
                          disabled={atLimit}
                          style={[styles.step, atLimit && styles.faint]}
                          onPress={() =>
                            setGroupQuantity(group.key, group.quantity + 1)
                          }
                          accessibilityLabel="More"
                          accessibilityState={{ disabled: atLimit }}
                        >
                          <Plus size={15} color={colors.foreground} />
                        </Touch>
                      </View>
                      <Touch
                        hitSlop={8}
                        onPress={() => setGroupQuantity(group.key, 0)}
                        accessibilityLabel="Remove"
                      >
                        <Trash2
                          size={18}
                          color={colors.mutedForeground}
                          strokeWidth={1.6}
                        />
                      </Touch>
                    </View>
                    {/* Why + stopped: the stock, or the stock + 10 made to
                        order (website f3a5785). */}
                    {atLimit && !problem && limit.max > 0 ? (
                      <Text style={styles.limitNote}>
                        {limit.stockOnly
                          ? `Only ${limit.max} in stock`
                          : `That's the most you can order: ${limit.max}`}
                      </Text>
                    ) : null}
                  </View>
                </View>
              );
            }}
          />
          <Sheet
            visible={!!sizeSheet}
            title="Size"
            onClose={() => setSizeSheet(null)}
          >
            {sizeSheet?.choices.map(c => {
              const on = c.size === lineSize(sizeSheet.item);
              // A sold-out size made to order can still be picked.
              const off = c.soldOut && !c.madeToOrder && !on;
              return (
                <Touch
                  key={c.size}
                  disabled={off}
                  style={[styles.sizeOption, off && styles.dim]}
                  onPress={() => changeSize(sizeSheet.group, sizeSheet.item, c)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on, disabled: off }}
                >
                  <Text style={[styles.sizeOptionText, on && styles.sizeOn]}>
                    {c.size}
                    {c.madeToOrder
                      ? ' (make to order)'
                      : c.soldOut
                      ? ' (sold out)'
                      : ''}
                  </Text>
                  {on ? <Check size={17} color={colors.primary} /> : null}
                </Touch>
              );
            })}
          </Sheet>
          <View style={[styles.summary, { paddingBottom: 12 + insets.bottom }]}>
            <View style={styles.totalRow}>
              <Sans>Subtotal</Sans>
              <Sans style={{ fontFamily: fonts.sansSemi }}>
                {formatINR(total)}
              </Sans>
            </View>
            {hasStockProblem ? (
              <Text style={styles.stockNote}>
                A piece in your cart is sold out - change it or remove it to
                check out.
              </Text>
            ) : null}
            <Button
              label="Place order"
              icon={
                <Lock
                  size={15}
                  color={
                    hasStockProblem
                      ? colors.mutedForeground
                      : colors.primaryForeground
                  }
                />
              }
              onPress={checkout}
              disabled={hasStockProblem}
              style={{ marginTop: 10 }}
            />
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                marginTop: 10,
              }}
            >
              <ShieldCheck size={14} color={colors.gold} />
              <Text style={styles.secure}>Secure payments by Razorpay</Text>
            </View>
          </View>
        </>
      )}
    </View>
  );
}

// Delivery is free for every customer, so the bag doesn't spend room saying
// so - it only offers the delivery date (the website's CartShippingEstimate):
// for the delivery address's PIN code, else for a PIN code typed here.
function DeliveryDate({
  items,
  pincode,
}: {
  items: CartItem[];
  pincode: string | null;
}) {
  const [typed, setTyped] = useState('');
  const [checkedPin, setCheckedPin] = useState<string | null>(null);
  const [eta, setEta] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const pin = pincode ?? checkedPin;
  // Customised pieces and sold-out sizes made to order take their extra days.
  const itemsKey = items
    .map(
      i =>
        `${i.productId}:${i.quantity}:${!!i.customisation}:${!!i.soldOutTerms}`,
    )
    .join(',');
  useEffect(() => {
    setEta(null);
    if (!pin || !/^\d{6}$/.test(pin) || !items.length) return;
    let alive = true;
    setChecking(true);
    cartDeliveryDate(pin, items).then(d => {
      if (!alive) return;
      setEta(d);
      setChecking(false);
    });
    return () => {
      alive = false;
      setChecking(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pin, itemsKey]);

  if (pincode && !eta) return null;
  return (
    <View style={styles.dateBlock}>
      {pincode ? null : (
        <View style={styles.pinRow}>
          <TextInput
            value={typed}
            onChangeText={t => setTyped(t.replace(/\D/g, '').slice(0, 6))}
            keyboardType="number-pad"
            maxLength={6}
            placeholder="Enter pincode for delivery date"
            placeholderTextColor={colors.mutedForeground}
            style={styles.pinInput}
            onSubmitEditing={() => typed.length === 6 && setCheckedPin(typed)}
          />
          <Touch
            style={[styles.pinCheck, typed.length !== 6 && styles.dim]}
            disabled={typed.length !== 6 || checking}
            onPress={() => setCheckedPin(typed)}
          >
            <Text style={styles.pinCheckText}>
              {checking ? '...' : 'Check'}
            </Text>
          </Touch>
        </View>
      )}
      {eta ? (
        <View style={styles.etaRow}>
          <Truck size={15} color={colors.success} />
          <Text style={styles.etaText}>
            Estimated delivery by {formatDateInWordsWithDay(eta)}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  dateBlock: { paddingHorizontal: 16, marginBottom: 8 },
  pinRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  pinInput: {
    flex: 1,
    height: 42,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.ivory,
    paddingHorizontal: 12,
    fontFamily: fonts.sans,
    fontSize: 14,
    color: colors.foreground,
  },
  pinCheck: {
    height: 42,
    paddingHorizontal: 16,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.foreground,
  },
  pinCheckText: {
    fontFamily: fonts.sansMedium,
    fontSize: 12,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    color: colors.foreground,
  },
  dim: { opacity: 0.5 },
  // + at its limit (the website's disabled:opacity-30).
  faint: { opacity: 0.3 },
  limitNote: {
    marginTop: 6,
    fontFamily: fonts.sans,
    fontSize: 11,
    color: colors.mutedForeground,
  },
  sizeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  sizePick: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 76,
    height: 32,
    paddingHorizontal: 10,
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: 'rgba(35,31,26,0.2)',
    backgroundColor: colors.background,
  },
  sizeText: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: colors.foreground,
  },
  sizeOption: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  sizeOptionText: {
    fontFamily: fonts.sans,
    fontSize: 15,
    color: colors.foreground,
  },
  sizeOn: { color: colors.primary, fontFamily: fonts.sansMedium },
  etaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  etaText: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: colors.success,
  },
  signinStrip: { backgroundColor: colors.ivory, padding: 16, marginBottom: 8 },
  signinText: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: colors.primary,
  },
  emptyLinks: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginTop: 24,
  },
  emptyLink: {
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  emptyLinkText: {
    fontFamily: fonts.sansMedium,
    fontSize: 11,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    color: colors.foreground,
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 32,
    paddingTop: 80,
  },
  emptyIcon: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 1,
    borderColor: colors.goldSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  line: {
    flexDirection: 'row',
    gap: 14,
    padding: 16,
    backgroundColor: colors.ivory,
    marginBottom: 8,
  },
  thumb: {
    width: 86,
    height: 115,
    overflow: 'hidden',
    backgroundColor: colors.background,
  },
  name: {
    fontFamily: fonts.sansMedium,
    fontSize: 14,
    color: colors.foreground,
  },
  variant: {
    fontFamily: fonts.sans,
    fontSize: 13,
    color: colors.mutedForeground,
    marginTop: 3,
  },
  price: {
    fontFamily: fonts.sansSemi,
    fontSize: 15,
    color: colors.foreground,
    marginTop: 6,
  },
  qtyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  step: {
    width: 34,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qty: {
    minWidth: 28,
    textAlign: 'center',
    fontFamily: fonts.sansMedium,
    fontSize: 14,
    color: colors.foreground,
  },
  summary: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.ivory,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 3,
  },
  secure: {
    fontFamily: fonts.sans,
    fontSize: 12,
    color: colors.mutedForeground,
  },
  stockProblem: {
    fontFamily: fonts.sansMedium,
    fontSize: 12,
    lineHeight: 17,
    color: colors.destructive,
    marginTop: 4,
  },
  stockNote: {
    fontFamily: fonts.sans,
    fontSize: 12,
    lineHeight: 17,
    color: colors.destructive,
    marginTop: 8,
  },
});
