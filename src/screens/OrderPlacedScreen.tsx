import { CheckCircle2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Eyebrow, Sans, Serif } from '@/components/ui';
import { formatPhone, toE164 } from '@/lib/auth';
import { formatDateInWordsWithDay } from '@/lib/dates';
import { formatINR } from '@/lib/format';
import {
  GuestPlaced,
  GuestVia,
  handOverGuestOrder,
  useGuestPlaced,
} from '@/lib/guestCheckout';
import { metaPurchase } from '@/lib/metaEvents';
import { goodsSplitRows, useGoodsSplitter } from '@/lib/orderAmounts';
import { loadPlacedOrder, Order, orderNumber, useMyOrders } from '@/lib/orders';
import { paymentModeLine } from '@/lib/paymentMode';
import { useGo, useParams } from '@/navigation';
import { colors, fonts } from '@/theme';

// After an order is placed (COD, wallet, or a verified online payment) - the
// website's OrderPlacedSummary: how it was paid and what was ordered, from
// the order itself.
export default function OrderPlacedScreen() {
  const { id } = useParams<'OrderPlaced'>();
  const go = useGo();
  const insets = useSafeAreaInsets();
  const { data: orders } = useMyOrders();
  // Placed without signing in: the order is read while the guest session
  // still owns it, then handed to the shopper's account and the session
  // ends (website OrderPlacedSummary, 17 Dec 2026).
  const guest = useGuestPlaced(st =>
    st.placed?.orderId === id ? st.placed : null,
  );
  const isGuest = !!guest;
  const [guestOrder, setGuestOrder] = useState<Order | null>(null);
  // The hand-over's answer; undefined while it runs.
  const [via, setVia] = useState<GuestVia | null | undefined>(undefined);
  useEffect(() => {
    if (!isGuest) return;
    // Not cancelled on unmount: the hand-over must finish (it ends the
    // guest session), even after "Continue shopping".
    loadPlacedOrder(id)
      .catch(() => null)
      .then(order => {
        if (order) setGuestOrder(order);
        return handOverGuestOrder(id);
      })
      .then(v => setVia(v))
      .catch(() => setVia(null));
  }, [id, isGuest]);
  // Product value / customisation / GST, as checkout showed them.
  const splitGoods = useGoodsSplitter();
  const o = guest ? guestOrder : orders?.find(x => x.id === id);
  const a = o?.shipping_address ?? {};
  const place = [a.city, a.state].filter(Boolean).join(', ');
  const split = o ? splitGoods(o.items, o) : null;
  // Meta Purchase, once per order (website OrderPlacedSummary).
  useEffect(() => {
    if (o)
      metaPurchase({
        id: o.id,
        total: Number(o.total),
        created_at: o.created_at,
        items: o.items,
      });
  }, [o]);

  return (
    <View style={styles.flex}>
      <ScrollView
        contentContainerStyle={[styles.body, { paddingTop: insets.top + 40 }]}
      >
        <View style={styles.center}>
          <CheckCircle2 size={64} color={colors.success} strokeWidth={1.4} />
          <Eyebrow style={styles.eyebrow}>Thank you</Eyebrow>
          <Serif style={styles.title}>Your order is placed</Serif>
          {o ? (
            // How it was paid: "Paid by UPI", or "Pay ₹X in cash when it
            // arrives" for Cash on Delivery (client, 24 Nov 2026).
            <Sans style={styles.note}>
              {paymentModeLine(o, Number(o.total))}.
              {guest ? '' : " We've emailed you the details."}
            </Sans>
          ) : null}
          <Sans style={styles.text}>Order {orderNumber(id)}</Sans>
          {guest ? (
            <GuestAccountNote
              guest={guest}
              via={via === undefined ? undefined : via ?? guest.via ?? null}
            />
          ) : null}
        </View>

        {o ? (
          <View style={styles.card}>
            {o.items.map(i => (
              <View key={i.id} style={styles.item}>
                <View style={styles.flex1}>
                  <Text style={styles.itemName} numberOfLines={2}>
                    {i.product_title}
                  </Text>
                  <Sans style={styles.small}>
                    {i.variant_title && i.variant_title !== 'Default'
                      ? `${i.variant_title} · `
                      : ''}
                    Qty {i.quantity}
                  </Sans>
                </View>
                <Sans>{formatINR(Number(i.price) * i.quantity)}</Sans>
              </View>
            ))}
            <View style={styles.rule} />
            {split ? (
              goodsSplitRows(split).map(([label, amount]) => (
                <Row key={label} label={label} value={formatINR(amount)} />
              ))
            ) : (
              <Row label="Subtotal" value={formatINR(o.subtotal)} />
            )}
            {Number(o.discount_amount) > 0 ? (
              <Row
                label={`Discount${
                  o.discount_code ? ` (${o.discount_code})` : ''
                }`}
                value={`-${formatINR(o.discount_amount)}`}
                primary
              />
            ) : null}
            <Row
              label="Delivery"
              value={
                Number(o.shipping_cost) > 0
                  ? formatINR(o.shipping_cost)
                  : 'Free'
              }
            />
            {Number(o.cod_charge) > 0 ? (
              <Row
                label="Cash on Delivery fee (incl. GST)"
                value={formatINR(o.cod_charge)}
              />
            ) : null}
            <View style={styles.rule} />
            <Row label="Total" value={formatINR(o.total)} strong />
            {Number(o.wallet_amount) > 0 ? (
              <Row
                label="Paid from your wallet"
                value={formatINR(o.wallet_amount)}
              />
            ) : null}
            <View style={styles.rule} />
            <Sans style={styles.small}>
              <Text style={styles.dark}>Delivering to</Text> {o.customer_name},{' '}
              {[
                a.address_line1,
                a.address_line2,
                place && a.pincode ? `${place} ${a.pincode}` : place,
              ]
                .filter(Boolean)
                .join(', ')}
            </Sans>
            {o.estimated_delivery_date ? (
              <Sans style={[styles.small, styles.gapSm]}>
                <Text style={styles.dark}>Expected by</Text>{' '}
                {formatDateInWordsWithDay(o.estimated_delivery_date)}
              </Sans>
            ) : null}
          </View>
        ) : null}
      </ScrollView>
      <View style={[styles.actions, { paddingBottom: insets.bottom + 20 }]}>
        <Button
          label={guest ? 'Sign in to track' : 'Track your order'}
          variant="outline"
          // A guest: My orders, which asks them to sign in (website: the
          // same link, /orders).
          onPress={() =>
            go(guest ? '/orders' : `/order/${id}`, { replace: true })
          }
        />
        <Button label="Continue shopping" onPress={() => go('/')} />
      </View>
    </View>
  );
}

// Where a guest's order went, and how to see it later (website 9085898,
// user 17 Dec 2026: name the account it went to, by mobile number or by
// email). The order goes to the account with the typed mobile number,
// else a new one with it, never by email (client 29 Dec 2026, point 6);
// `via` is "mobile" since then. Only what the shopper typed is shown. via: undefined =
// the hand-over is still running, null = not known (the server's sweep
// finishes it within minutes).
function GuestAccountNote({
  guest,
  via,
}: {
  guest: GuestPlaced;
  via: GuestVia | null | undefined;
}) {
  const email = <Text style={styles.dark}>{guest.email}</Text>;
  const mobile = (
    <Text style={styles.dark}>
      {formatPhone(toE164(guest.phone)) || guest.phone}
    </Text>
  );
  return (
    <View style={styles.guestNote}>
      <Sans style={styles.guestText}>
        We've emailed the details to{' '}
        <Text style={styles.dark}>{guest.email}</Text>.
      </Sans>
      {via === undefined ? (
        <View style={styles.guestBusy} accessibilityLiveRegion="polite">
          <ActivityIndicator size="small" color={colors.mutedForeground} />
          <Sans style={styles.guestMuted}>
            Adding the order to your AllBoutiqs account...
          </Sans>
        </View>
      ) : (
        <Sans style={[styles.guestMuted, styles.gapSm]}>
          {via === 'mobile' ? (
            <>
              The order is in your AllBoutiqs account for {mobile}. To track it,
              sign in with this mobile number and a one-time code, then open My
              Orders.
            </>
          ) : via === 'email' ? (
            <>
              The order is in your AllBoutiqs account for {email}. To track it,
              sign in with this email and a one-time code, then open My Orders.
            </>
          ) : via === 'both' ? (
            <>
              The order is in your AllBoutiqs account for {email} and {mobile}.
              To track it, sign in with either and a one-time code, then open My
              Orders.
            </>
          ) : (
            <>
              The order is being added to your AllBoutiqs account for {mobile};
              it can take a few minutes. To track it, sign in with this mobile
              number and a one-time code, then open My Orders.
            </>
          )}
        </Sans>
      )}
    </View>
  );
}

function Row({
  label,
  value,
  strong,
  primary,
}: {
  label: string;
  value: string;
  strong?: boolean;
  primary?: boolean;
}) {
  const tone = strong ? styles.strong : primary ? styles.primary : styles.muted;
  return (
    <View style={styles.row}>
      <Sans style={tone}>{label}</Sans>
      <Sans style={[strong && styles.strong, primary && styles.primary]}>
        {value}
      </Sans>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.ivory },
  flex1: { flex: 1 },
  body: { paddingHorizontal: 24, paddingBottom: 24 },
  center: { alignItems: 'center' },
  eyebrow: { marginTop: 20 },
  title: { fontSize: 30, marginTop: 6, textAlign: 'center' },
  text: { marginTop: 14, color: colors.foreground },
  note: {
    marginTop: 12,
    color: colors.mutedForeground,
    textAlign: 'center',
    lineHeight: 21,
  },
  card: {
    marginTop: 24,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    padding: 16,
  },
  item: { flexDirection: 'row', gap: 12, paddingVertical: 8 },
  itemName: {
    fontFamily: fonts.sans,
    fontSize: 14,
    color: colors.foreground,
  },
  small: { fontSize: 13, color: colors.mutedForeground, lineHeight: 19 },
  dark: { color: colors.foreground },
  gapSm: { marginTop: 4 },
  rule: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
    marginVertical: 10,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 3,
  },
  muted: { color: colors.mutedForeground },
  primary: { color: colors.primary },
  strong: { fontFamily: fonts.sansSemi, fontSize: 16 },
  actions: { gap: 10, paddingHorizontal: 24, paddingTop: 12 },
  guestNote: {
    marginTop: 18,
    alignSelf: 'stretch',
    borderWidth: 1,
    borderColor: colors.gold,
    backgroundColor: colors.background,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  guestText: { fontSize: 13, lineHeight: 20, color: colors.foreground },
  guestMuted: { fontSize: 13, lineHeight: 20, color: colors.mutedForeground },
  guestBusy: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
  },
});
