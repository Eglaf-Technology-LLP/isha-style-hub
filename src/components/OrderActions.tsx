import { useQueryClient } from '@tanstack/react-query';
import {
  Check,
  Landmark,
  Receipt,
  RotateCcw,
  Wallet,
} from 'lucide-react-native';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { formatDateInWords, formatDateTimeInWords } from '@/lib/dates';
import { formatINR } from '@/lib/format';
import { tap } from '@/lib/haptics';
import {
  BANK_DETAILS_FIELDS,
  BANK_REFUND_DAYS,
  CANCEL_REASONS,
  CANCELLATION_FEE_PCT,
  cancellationFeeOn,
  cancellableParts,
  cancelParts,
  checkReorder,
  isPaidFromWallet,
  isPaidOnline,
  Order,
  orderNumber,
  partCancelRefund,
  RefundCharge,
  refundChargeLabel,
  Refund,
  RefundMethod,
  REFUND_METHOD_LABEL,
  refundOptions,
  ReorderLine,
  useRefundCharge,
} from '@/lib/orders';
import {
  REFUND_PROCESSING_NOTE,
  REFUND_STATE_LABEL,
  refundDestinationText,
  useOrderRefunds,
} from '@/lib/orderRefunds';
import { metaAddToCart } from '@/lib/metaEvents';
import { type CartItem, useCart } from '@/lib/stores';
import { refundReceiptHtml } from '@/lib/taxDocsHtml';
import { toast } from '@/lib/toast';
import { CONFIG } from '@/config';
import { useGo } from '@/navigation';
import { sizedPhoto } from '@/lib/photo';
import { colors, fonts } from '@/theme';
import { Sheet } from './Listing';
import { PdfButton } from './PdfButton';
import { Button, Eyebrow, Sans, Touch } from './ui';

// ---------- where the refund goes ----------

export function RefundPicker({
  options,
  value,
  onChange,
  context,
  orderId,
  charge,
  refundAmount,
}: {
  options: RefundMethod[];
  value: RefundMethod | null;
  onChange: (m: RefundMethod) => void;
  context: 'return' | 'cancel';
  orderId: string;
  charge: RefundCharge | null;
  // A cancel: what the selected items refund before any cancellation fee,
  // shown on every option with what that option gives back.
  refundAmount?: number | null;
}) {
  const when =
    context === 'return'
      ? 'as soon as your items pass our quality check'
      : 'as soon as you cancel';
  // A cancel (website 964895b, client 14 Dec 2026): the wallet gets it all;
  // the original payment keeps a 5% cancellation fee, GST included.
  const cancelFee =
    context === 'cancel' && refundAmount != null
      ? cancellationFeeOn(refundAmount)
      : 0;
  const cancelRefundFor = (m: RefundMethod): string | null => {
    if (context !== 'cancel' || refundAmount == null) return null;
    if (m !== 'original')
      return `Refund ${formatINR(refundAmount)} - the full amount, no fee`;
    return `Refund ${formatINR(
      refundAmount - cancelFee,
    )} - a ${CANCELLATION_FEE_PCT}% cancellation fee of ${formatINR(
      cancelFee,
    )} (GST included) is kept`;
  };
  const cancelRefund = cancelRefundFor('wallet');
  if (options.length === 1 && options[0] === 'wallet') {
    return (
      <View style={styles.note}>
        <Wallet size={16} color={colors.mutedForeground} />
        <View style={styles.flex}>
          {cancelRefund ? (
            <Text style={styles.refundAmount}>{cancelRefund}</Text>
          ) : null}
          <Sans style={styles.muted}>
            This order was paid from your AllBoutiqs wallet, so the refund goes
            back to your wallet {when}.
          </Sans>
        </View>
      </View>
    );
  }
  // The refund charge is only on a Cash on Delivery order's bank transfer
  // (client, 10 Nov 2026); back to the online payment is always in full.
  const chargeText = charge
    ? ` A refund charge of ${refundChargeLabel(charge)} is deducted.`
    : ' No refund charge on this one.';
  const text: Record<RefundMethod, string> = {
    wallet: cancelRefund
      ? `Added to your wallet ${when}. Spend it on your next order.`
      : `Instant and free - added to your wallet ${when}. Use the full amount on your next order.`,
    // A cancel: the fee is only on what goes back to the card / UPI.
    original:
      context === 'return'
        ? 'Back to the card, UPI or netbanking you paid with, after the quality check. Banks usually take 5-7 working days.' +
          ' The full amount - no refund charge.'
        : 'Back to the card, UPI or netbanking you paid with. Banks usually take 5-7 working days.' +
          ' Any part you paid from your AllBoutiqs wallet goes back to the wallet in full.',
    bank: `Email us your bank details. We transfer the refund within ${BANK_REFUND_DAYS} working days after the quality check.${chargeText}`,
  };
  const icon = { wallet: Wallet, original: RotateCcw, bank: Landmark };
  return (
    <View>
      <Text style={styles.label}>How would you like your refund?</Text>
      {options.map(m => {
        const Icon = icon[m];
        const on = value === m;
        return (
          <Touch
            key={m}
            style={[styles.method, on && styles.methodOn]}
            onPress={() => onChange(m)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
          >
            <View style={[styles.radio, on && styles.radioOn]}>
              {on ? <View style={styles.radioDot} /> : null}
            </View>
            <View style={styles.flex}>
              <View style={styles.inline}>
                <Icon size={15} color={colors.foreground} />
                <Text style={styles.methodTitle}>{REFUND_METHOD_LABEL[m]}</Text>
              </View>
              {cancelRefundFor(m) ? (
                <Sans style={styles.refundLine}>{cancelRefundFor(m)}</Sans>
              ) : null}
              <Sans style={styles.small}>{text[m]}</Sans>
            </View>
          </Touch>
        );
      })}
      {value === 'bank' ? (
        <BankDetailsNote orderRef={orderNumber(orderId)} />
      ) : null}
      {options.includes('wallet') ? (
        <Sans style={styles.tiny}>
          Wallet balance can be spent on any AllBoutiqs order. It can't be
          withdrawn to a bank account or transferred to someone else.
        </Sans>
      ) : null}
    </View>
  );
}

// What a Cash on Delivery customer sends us for a bank refund.
export function BankDetailsNote({ orderRef }: { orderRef: string }) {
  const subject = encodeURIComponent(
    `Bank details for refund - order ${orderRef}`,
  );
  return (
    <View style={styles.bank}>
      <Text style={styles.bankText}>
        Email these details to{' '}
        <Text
          style={styles.bankLink}
          onPress={() =>
            Linking.openURL(`mailto:${CONFIG.supportEmail}?subject=${subject}`)
          }
        >
          {CONFIG.supportEmail}
        </Text>{' '}
        with your order number <Text style={styles.bankStrong}>{orderRef}</Text>
        :
      </Text>
      {BANK_DETAILS_FIELDS.map(field => (
        <Text key={field} style={styles.bankText}>
          {'\u2022'} {field}
        </Text>
      ))}
      <Text style={[styles.bankText, styles.bankLast]}>
        We transfer the refund within {BANK_REFUND_DAYS} working days after your
        items pass our quality check.
      </Text>
    </View>
  );
}

// ---------- cancel ----------

// A part can be cancelled only until the courier picks it up (website
// OrderCancellationDialog).
const FINISHED_STATUSES = ['delivered', 'cancelled', 'returned'];
const blockedNote = (status: string) =>
  FINISHED_STATUSES.includes(status)
    ? `Already ${status} - can't be cancelled`
    : "Already with the courier - can't be cancelled";

export function CancelSheet({
  order,
  visible,
  onClose,
}: {
  order: Order;
  visible: boolean;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const { data: charge } = useRefundCharge();
  const parts = order.shipments.map(s => ({
    part: s,
    blocked: !cancellableParts(order).some(c => c.id === s.id),
    items: order.items.filter(i => i.vendor_order_id === s.id),
  }));
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const paidOnline = isPaidOnline(order);
  const fromWallet = isPaidFromWallet(order);
  const needsChoice = paidOnline && !fromWallet;
  const [method, setMethod] = useState<RefundMethod | null>(
    fromWallet ? 'wallet' : null,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      // Everything that can still be cancelled starts ticked.
      setPicked(
        Object.fromEntries(
          parts.filter(p => !p.blocked).map(p => [p.part.id, true]),
        ),
      );
      setReason('');
      setNotes('');
      setError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const chosen = parts
    .filter(p => !p.blocked && picked[p.part.id])
    .map(p => p.part.id);
  // The refund for what's ticked, before any cancellation fee (the picker
  // shows what each refund method gives back): each part's items and
  // delivery charge less its coupon share, as the server.
  const selectedRefund = parts
    .filter(p => chosen.includes(p.part.id))
    .reduce((sum, p) => sum + partCancelRefund(p.part, p.items), 0);
  const isCashOnDelivery = order.payment_method === 'cod';

  const submit = async () => {
    if (!chosen.length) return setError('Choose what to cancel.');
    if (!reason) return setError('Please choose a reason.');
    if (needsChoice && !method)
      return setError("Please choose how you'd like your refund.");
    setBusy(true);
    const r = await cancelParts(
      chosen,
      reason === 'Other' && notes.trim() ? notes.trim() : reason,
      needsChoice || fromWallet ? method ?? undefined : undefined,
      paidOnline,
    );
    setBusy(false);
    if (r.error) return setError(r.error);
    qc.invalidateQueries({ queryKey: ['orders'] });
    qc.invalidateQueries({ queryKey: ['refunds'] });
    qc.invalidateQueries({ queryKey: ['wallet'] });
    toast(r.message, { important: true });
    onClose();
  };

  return (
    <Sheet
      visible={visible}
      title="Cancel order"
      onClose={onClose}
      scroll
      footer={
        <View>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Button
            label={busy ? 'Cancelling...' : 'Cancel selected items'}
            variant="dark"
            onPress={submit}
            disabled={busy}
            style={styles.gapSm}
          />
        </View>
      }
    >
      <Sans style={styles.small}>
        Select the items you'd like to cancel. This can't be undone.
      </Sans>
      {parts.length > 1 ? (
        <Text style={styles.label}>What would you like to cancel?</Text>
      ) : null}
      {parts.map(({ part, blocked, items }) => (
        <View key={part.id}>
          <Touch
            key={part.id}
            disabled={blocked}
            style={[styles.part, blocked && styles.dim]}
            onPress={() => setPicked(p => ({ ...p, [part.id]: !p[part.id] }))}
            accessibilityRole="checkbox"
            accessibilityState={{
              checked: !blocked && !!picked[part.id],
              disabled: blocked,
            }}
          >
            <View
              style={[styles.box, !blocked && picked[part.id] && styles.boxOn]}
            >
              {!blocked && picked[part.id] ? (
                <Check
                  size={13}
                  color={colors.primaryForeground}
                  strokeWidth={3}
                />
              ) : null}
            </View>
            <View style={[styles.flex, styles.cancelItems]}>
              {items.map(i => (
                <View key={i.id} style={styles.cancelItem}>
                  {i.image ? (
                    <Image
                      source={{ uri: sizedPhoto(i.image, 720) }}
                      style={styles.cancelThumb}
                    />
                  ) : (
                    <View
                      style={[styles.cancelThumb, styles.cancelThumbEmpty]}
                    />
                  )}
                  <View style={styles.flex}>
                    <Text style={styles.itemLine} numberOfLines={1}>
                      {i.product_title}
                    </Text>
                    <Sans style={styles.small}>
                      {[
                        i.variant_title,
                        i.size ? `Size: ${i.size}` : null,
                        i.color ? `Colour: ${i.color}` : null,
                        `Qty: ${i.quantity}`,
                        formatINR(i.price * i.quantity),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </Sans>
                  </View>
                </View>
              ))}
              {blocked ? (
                <Sans style={[styles.small, styles.bad]}>
                  {blockedNote(part.status)}
                </Sans>
              ) : null}
            </View>
          </Touch>
          {items.length > 1 && !blocked ? (
            <Sans style={[styles.tiny, styles.together]}>
              These items ship together
            </Sans>
          ) : null}
        </View>
      ))}

      <Text style={styles.label}>Reason</Text>
      {CANCEL_REASONS.map(r => (
        <Touch
          key={r}
          style={styles.reason}
          onPress={() => setReason(r)}
          accessibilityRole="radio"
          accessibilityState={{ checked: reason === r }}
        >
          <View style={[styles.radio, reason === r && styles.radioOn]}>
            {reason === r ? <View style={styles.radioDot} /> : null}
          </View>
          <Text style={styles.reasonText}>{r}</Text>
        </Touch>
      ))}
      {reason === 'Other' ? (
        <TextInput
          value={notes}
          onChangeText={setNotes}
          placeholder="Tell us more (optional)"
          placeholderTextColor={colors.mutedForeground}
          multiline
          style={styles.notes}
        />
      ) : null}

      {needsChoice || fromWallet ? (
        <View style={styles.gapTop}>
          <RefundPicker
            options={refundOptions(order.payment_method)}
            value={method}
            onChange={setMethod}
            context="cancel"
            orderId={order.id}
            charge={charge ?? null}
            refundAmount={chosen.length ? selectedRefund : null}
          />
        </View>
      ) : null}

      {isCashOnDelivery ? (
        <Sans style={[styles.note, styles.codNote]}>
          Cash on Delivery: you haven't paid for this order, so there is nothing
          to refund and no cancellation fee.
        </Sans>
      ) : null}
    </Sheet>
  );
}

// ---------- reorder ----------

export function ReorderSheet({
  order,
  visible,
  onClose,
}: {
  order: Order;
  visible: boolean;
  onClose: () => void;
}) {
  const go = useGo();
  const addItem = useCart(st => st.addItem);
  const [lines, setLines] = useState<ReorderLine[] | null>(null);
  // Every available line starts ticked; the shopper can leave any out
  // (website ReorderDialog).
  const [picked, setPicked] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!visible) return;
    setLines(null);
    checkReorder(order.items).then(checked => {
      setLines(checked);
      setPicked(
        Object.fromEntries(
          checked
            .filter(l => l.availability === 'available')
            .map(l => [l.item.id, true]),
        ),
      );
    });
  }, [visible, order.items]);

  const all = lines ?? [];
  const available = all.filter(l => l.availability === 'available');
  const chosen = available.filter(l => picked[l.item.id]);

  const add = () => {
    if (!chosen.length) return;
    const added: CartItem[] = [];
    for (const l of chosen) {
      const i = l.item;
      const line: CartItem = {
        productId: i.product_id,
        productName: i.product_title,
        productImage: i.image,
        vendorId: i.vendor_id,
        variantId: i.variant_id,
        variantTitle:
          i.variant_title ||
          [i.size, i.color].filter(Boolean).join(' / ') ||
          'Default',
        price: {
          amount: String(l.currentPrice ?? i.price),
          currencyCode: 'INR',
        },
        quantity: l.availableQuantity,
        selectedOptions: [
          ...(i.size ? [{ name: 'Size', value: i.size }] : []),
          ...(i.color ? [{ name: 'Colour', value: i.color }] : []),
        ],
      };
      addItem(line);
      added.push(line);
    }
    // Meta AddToCart, as the website's reorder.
    metaAddToCart(added);
    tap();
    const plural = (n: number) => `${n} item${n === 1 ? '' : 's'}`;
    const skipped = all.length - chosen.length;
    toast(
      `${plural(chosen.length)} added to your bag.${
        skipped > 0 ? ` ${plural(skipped)} skipped.` : ''
      }`,
    );
    onClose();
    go('/bag');
  };

  return (
    <Sheet visible={visible} title="Reorder" onClose={onClose} scroll>
      <Sans style={styles.small}>
        We checked current price and stock for these items - anything that's
        changed is shown below.
      </Sans>
      {!lines ? (
        <ActivityIndicator color={colors.primary} style={styles.gapTop} />
      ) : null}
      {all.map(l => {
        const i = l.item;
        const disabled = l.availability !== 'available';
        const on = !disabled && !!picked[i.id];
        return (
          <Touch
            key={i.id}
            disabled={disabled}
            style={[styles.part, disabled && styles.dim]}
            onPress={() => setPicked(p => ({ ...p, [i.id]: !p[i.id] }))}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on, disabled }}
          >
            <View style={[styles.box, on && styles.boxOn]}>
              {on ? (
                <Check
                  size={13}
                  color={colors.primaryForeground}
                  strokeWidth={3}
                />
              ) : null}
            </View>
            {i.image ? (
              <Image
                source={{ uri: sizedPhoto(i.image, 720) }}
                style={styles.cancelThumb}
              />
            ) : (
              <View style={[styles.cancelThumb, styles.cancelThumbEmpty]} />
            )}
            <View style={styles.flex}>
              <Text style={styles.itemLine} numberOfLines={1}>
                {i.product_title}
              </Text>
              <Sans style={styles.small}>
                {[
                  i.size ? `Size: ${i.size}` : null,
                  i.color ? `Colour: ${i.color}` : null,
                  `Qty: ${i.quantity}`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Sans>
              {l.availability === 'unavailable' ? (
                <Sans style={[styles.small, styles.bad]}>
                  No longer available
                </Sans>
              ) : l.availability === 'out_of_stock' ? (
                <Sans style={[styles.small, styles.bad]}>Out of stock</Sans>
              ) : l.availableQuantity < i.quantity ? (
                <Sans style={styles.small}>
                  Only {l.availableQuantity} left - quantity reduced
                </Sans>
              ) : null}
              {!disabled && l.priceChanged && l.currentPrice != null ? (
                <Sans style={styles.small}>
                  <Text style={styles.was}>{formatINR(i.price)}</Text>{' '}
                  <Text
                    style={l.currentPrice > i.price ? styles.bad : styles.good}
                  >
                    {formatINR(l.currentPrice)} now
                  </Text>
                </Sans>
              ) : null}
            </View>
          </Touch>
        );
      })}
      {lines ? (
        available.length ? (
          <>
            <Sans style={[styles.small, styles.gapTop]}>
              {chosen.length} of {all.length} item
              {all.length === 1 ? '' : 's'} will be added to your bag.
            </Sans>
            <Button
              label="Add to bag"
              onPress={add}
              disabled={!chosen.length}
              style={styles.gapSm}
            />
          </>
        ) : (
          <Sans style={[styles.small, styles.gapTop]}>
            None of these items are available anymore.
          </Sans>
        )
      ) : null}
    </Sheet>
  );
}

// ---------- refund history ----------

// Every refund on the order, wherever it went (src/lib/orderRefunds.ts):
// gateway refunds and what each cancelled part was owed - "Refunded to your
// AllBoutiqs Wallet" at once, "Being refunded to your original payment
// method" until the gateway has processed it (client, 27 Nov 2026; website
// RefundHistory, 4b0e1ed). A customer isn't shown "failed": AllBoutiqs sorts
// it out, the money is still on its way to them.
export function RefundHistory({
  orderId,
  customerName,
}: {
  orderId: string;
  customerName?: string;
}) {
  const { data } = useOrderRefunds([orderId]);
  const [receipt, setReceipt] = useState<Refund | null>(null);
  const entries = data?.get(orderId) ?? [];
  if (!entries.length) return null;
  return (
    <View>
      <Eyebrow style={styles.head}>Refunds</Eyebrow>
      {entries.map(e => {
        const state = e.state === 'failed' ? 'processing' : e.state;
        const where = e.destination
          ? refundDestinationText([e.destination])
          : '';
        const gw = e.gateway;
        return (
          <View key={e.id} style={styles.refund}>
            <View style={styles.flex}>
              <Text style={styles.itemLine}>{formatINR(e.amount)}</Text>
              <Sans style={styles.small}>
                {where
                  ? `${
                      state === 'refunded' ? 'Refunded' : 'Being refunded'
                    } ${where}`
                  : 'Not sent yet - AllBoutiqs is sorting it out'}
              </Sans>
              {state === 'processing' ? (
                <Sans style={styles.small}>{REFUND_PROCESSING_NOTE}</Sans>
              ) : null}
              {e.reason ? <Sans style={styles.small}>{e.reason}</Sans> : null}
              <Sans style={styles.small}>
                {e.destination === 'wallet' ? 'Credited' : 'Started'} on{' '}
                {formatDateTimeInWords(e.at)}
              </Sans>
              {gw?.razorpay_refund_id ? (
                <Sans style={styles.small}>
                  Razorpay refund #{gw.razorpay_refund_id}
                </Sans>
              ) : null}
              {gw?.status === 'processed' && gw.gateway_processed_at ? (
                <Sans style={[styles.small, styles.good]}>
                  Processed by the payment gateway on{' '}
                  {formatDateTimeInWords(gw.gateway_processed_at)} - the bank
                  can take a few more days to show it.
                </Sans>
              ) : null}
              {gw?.status === 'processed' ? (
                <Touch
                  hitSlop={8}
                  style={styles.receiptLink}
                  onPress={() => setReceipt(gw)}
                  accessibilityRole="button"
                >
                  <Receipt size={13} color={colors.foreground} />
                  <Text style={styles.receiptLinkText}>Receipt</Text>
                </Touch>
              ) : null}
            </View>
            <Text
              style={[
                styles.refundStatus,
                state === 'processing' && styles.refundProcessing,
              ]}
            >
              {REFUND_STATE_LABEL[state]}
            </Text>
          </View>
        );
      })}
      <RefundReceipt
        refund={receipt}
        customerName={customerName}
        onClose={() => setReceipt(null)}
      />
    </View>
  );
}

// One refund's receipt (website RefundReceiptDialog), with the website's
// "Print / Save as PDF".
function RefundReceipt({
  refund,
  customerName,
  onClose,
}: {
  refund: Refund | null;
  customerName?: string;
  onClose: () => void;
}) {
  return (
    <Sheet visible={!!refund} title="Refund Receipt" onClose={onClose}>
      {refund ? (
        <View>
          <View style={styles.receiptHead}>
            <Text style={styles.receiptBrand}>AllBoutiqs</Text>
            <Sans style={styles.small}>
              {CONFIG.supportEmail} · {CONFIG.supportPhone}
            </Sans>
          </View>
          <View style={styles.receiptGrid}>
            <ReceiptField
              label="Order Reference"
              value={orderNumber(refund.order_id)}
            />
            <ReceiptField
              label="Refund Date"
              value={formatDateInWords(refund.initiated_at)}
            />
            <ReceiptField label="Customer" value={customerName || '-'} />
            <ReceiptField
              label="Razorpay Refund ID"
              value={refund.razorpay_refund_id || '-'}
            />
          </View>
          <View style={styles.receiptRow}>
            <Sans style={styles.small}>Refund Reason</Sans>
            <Text style={styles.receiptValue}>{refund.reason || '-'}</Text>
          </View>
          <View style={[styles.receiptRow, styles.receiptTotal]}>
            <Text style={styles.receiptValue}>Amount Refunded</Text>
            <Text style={styles.receiptAmount}>
              {formatINR(Number(refund.amount))}
            </Text>
          </View>
          {refund.gateway_processed_at ? (
            <Sans style={[styles.small, styles.receiptRow]}>
              Processed by Razorpay on{' '}
              {formatDateTimeInWords(refund.gateway_processed_at)}. Bank credit
              to your original payment method can take a few additional days to
              reflect.
            </Sans>
          ) : null}
          <PdfButton
            title={`Refund receipt ${orderNumber(refund.order_id)}`}
            docs={() => [refundReceiptHtml(refund, customerName)]}
          />
        </View>
      ) : null}
    </Sheet>
  );
}

function ReceiptField({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.receiptField}>
      <Sans style={styles.small}>{label}</Sans>
      <Text style={styles.receiptValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  gapSm: { marginTop: 10 },
  gapTop: { marginTop: 16 },
  dim: { opacity: 0.5 },
  head: { color: colors.foreground, marginBottom: 10 },
  label: {
    fontFamily: fonts.sansMedium,
    fontSize: 12,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: colors.foreground,
    marginTop: 14,
    marginBottom: 8,
  },
  small: {
    fontSize: 12,
    color: colors.mutedForeground,
    marginTop: 3,
    lineHeight: 18,
  },
  tiny: {
    fontSize: 11,
    color: colors.mutedForeground,
    marginTop: 8,
    lineHeight: 16,
  },
  bad: { color: colors.destructive },
  good: { color: colors.success },
  cancelItems: { gap: 8 },
  cancelItem: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cancelThumb: { width: 48, height: 48, backgroundColor: colors.ivory },
  cancelThumbEmpty: { backgroundColor: colors.muted },
  was: { textDecorationLine: 'line-through' },
  together: { marginTop: 0, marginBottom: 6, paddingLeft: 8 },
  receiptLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 6,
    alignSelf: 'flex-start',
  },
  receiptLinkText: {
    fontFamily: fonts.sansMedium,
    fontSize: 12,
    color: colors.foreground,
    textDecorationLine: 'underline',
  },
  receiptHead: {
    alignItems: 'center',
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  receiptBrand: {
    fontFamily: fonts.serif,
    fontSize: 20,
    color: colors.foreground,
  },
  receiptGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingTop: 12,
    rowGap: 10,
  },
  receiptField: { width: '50%', paddingRight: 8 },
  receiptRow: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  receiptTotal: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
  },
  receiptValue: {
    fontFamily: fonts.sans,
    fontSize: 14,
    color: colors.foreground,
    marginTop: 2,
  },
  receiptAmount: {
    fontFamily: fonts.sansSemi,
    fontSize: 18,
    color: colors.foreground,
  },
  muted: { fontSize: 14, color: colors.mutedForeground, lineHeight: 20 },
  refundAmount: {
    fontFamily: fonts.sansMedium,
    fontSize: 14,
    color: colors.foreground,
    marginBottom: 2,
  },
  refundLine: { fontSize: 14, color: colors.foreground, marginTop: 3 },
  codNote: {
    marginTop: 16,
    fontSize: 14,
    lineHeight: 20,
    color: colors.mutedForeground,
  },
  error: {
    fontFamily: fonts.sansMedium,
    color: colors.destructive,
    marginTop: 10,
  },
  note: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: colors.muted,
    padding: 12,
  },
  method: {
    flexDirection: 'row',
    gap: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 8,
  },
  methodOn: { borderColor: colors.primary, backgroundColor: colors.accent },
  methodTitle: {
    fontFamily: fonts.sansMedium,
    fontSize: 14,
    color: colors.foreground,
  },
  bank: {
    marginTop: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.gold,
    backgroundColor: colors.ivory,
  },
  bankText: {
    fontFamily: fonts.sans,
    fontSize: 12,
    lineHeight: 18,
    color: colors.foreground,
  },
  bankLink: { fontFamily: fonts.sansMedium, textDecorationLine: 'underline' },
  bankStrong: { fontFamily: fonts.sansSemi },
  bankLast: { marginTop: 6 },
  radio: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: colors.foreground,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  radioOn: { borderColor: colors.primary },
  radioDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: colors.primary,
  },
  part: {
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  box: {
    width: 18,
    height: 18,
    borderWidth: 1.5,
    borderColor: colors.foreground,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  boxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  itemLine: {
    fontFamily: fonts.sansMedium,
    fontSize: 14,
    color: colors.foreground,
  },
  reason: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
  },
  reasonText: {
    fontFamily: fonts.sans,
    fontSize: 14,
    color: colors.foreground,
  },
  notes: {
    minHeight: 70,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    padding: 10,
    fontFamily: fonts.sans,
    fontSize: 14,
    color: colors.foreground,
    textAlignVertical: 'top',
  },
  reorderRow: {
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  refund: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8 },
  refundStatus: {
    fontFamily: fonts.sansMedium,
    fontSize: 12,
    color: colors.success,
  },
  // Amber while on its way (website REFUND_STATE_STYLE).
  refundProcessing: { color: '#92400E' },
});
