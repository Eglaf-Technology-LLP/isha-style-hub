import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Camera,
  Check,
  ImagePlus,
  Truck,
  Video,
  X,
} from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { CONFIG } from '@/config';
import { formatDateInWords } from '@/lib/dates';
import { formatINR } from '@/lib/format';
import {
  BANK_REFUND_DAYS,
  CHARGE_FREE_RETURN_REASONS,
  Order,
  OrderItem,
  orderNumber,
  RefundMethod,
  REFUND_METHOD_LABEL,
  refundOptions,
  useRefundCharge,
} from '@/lib/orders';
import {
  MAX_PHOTOS_PER_ITEM,
  MIN_PHOTOS_PER_ITEM,
  PHOTO_FORMATS,
  photoProblem,
  pickPhotos,
  pickVideo,
  RETURN_REASONS,
  RETURN_REASONS_CUSTOMISED,
  RETURN_STATUS_LABEL,
  ReturnRequest,
  returnItemPhotos,
  uploadPhoto,
  uploadVideo,
  useReturnActions,
  useReturnRequests,
  VIDEO_FORMATS,
  videoProblem,
} from '@/lib/returns';
import { supabase } from '@/lib/supabase';
import { toast } from '@/lib/toast';
import { LegalKind, LegalModal } from '@/screens/LegalScreen';
import { colors, fonts } from '@/theme';
import { Sheet } from './Listing';
import { BankDetailsNote, RefundPicker } from './OrderActions';
import { Button, Eyebrow, Sans, Touch } from './ui';

function useEvidenceRequired() {
  return useQuery({
    queryKey: ['return-evidence-required'],
    staleTime: 30 * 60 * 1000,
    queryFn: async () => {
      const { data } = await supabase
        .from('platform_settings')
        .select('return_evidence_required')
        .maybeSingle();
      return data?.return_evidence_required !== false;
    },
  });
}

// Return & Refund is the only request (website ed8f1dfa, client 4 Dec 2026:
// no exchange; the database refuses a new exchange request too). A piece
// that isn't returnable can't come back; a customised one only damaged or
// wrong, within 24 hours. One optional video per request, as the website's
// form (the unboxing video now goes here: Report a problem is gone).
export function ReturnSheet({
  order,
  items,
  visible,
  onClose,
}: {
  order: Order;
  // Items still inside their return window and not already in a request.
  items: OrderItem[];
  visible: boolean;
  onClose: () => void;
}) {
  const { submit } = useReturnActions(order.id);
  const { data: evidenceRequired = true } = useEvidenceRequired();
  const { data: charge } = useRefundCharge();
  const isCustom = (i: OrderItem) => !!i.customisation;
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [photos, setPhotos] = useState<Record<string, string[]>>({});
  // An item id while its photos upload, 'video' while the video does.
  const [uploading, setUploading] = useState<string | null>(null);
  const [video, setVideo] = useState<{ url: string; label: string } | null>(
    null,
  );
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const choices = refundOptions(order.payment_method);
  const [method, setMethod] = useState<RefundMethod | null>(
    choices.length === 1 ? choices[0] : null,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The Return & Refund Policy, opened over this sheet so the request isn't
  // lost (the website opens it in a new tab; dcdebc0).
  const [policy, setPolicy] = useState<LegalKind | null>(null);

  useEffect(() => {
    if (!visible) return;
    setPicked({});
    setPhotos({});
    setVideo(null);
    setReason('');
    setNotes('');
    setError(null);
    setMethod(choices.length === 1 ? choices[0] : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  // A returnable piece, or a customised one (damaged / wrong item).
  const allowed = (i: OrderItem) => i.is_returnable || isCustom(i);
  const chosen = items.filter(i => picked[i.id] && allowed(i));
  const customisedChosen = chosen.some(isCustom);
  const reasons = customisedChosen ? RETURN_REASONS_CUSTOMISED : RETURN_REASONS;
  useEffect(() => {
    if (reason && !reasons.includes(reason)) setReason('');
  }, [reasons, reason]);

  const addVideo = async (camera: boolean) => {
    const asset = await pickVideo(camera);
    if (!asset) return;
    const refused = videoProblem(asset);
    if (refused) return toast(refused, { important: true });
    setUploading('video');
    const url = await uploadVideo(asset, 'returns');
    setUploading(null);
    if (!url)
      return toast('Video upload failed - please try again', {
        important: true,
      });
    const mb = (asset.fileSize ?? 0) / 1024 / 1024;
    const secs = Math.round(asset.duration ?? 0);
    setVideo({
      url,
      label: [
        secs
          ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`
          : null,
        mb ? `${mb.toFixed(1)} MB` : null,
      ]
        .filter(Boolean)
        .join(' · '),
    });
  };

  const addPhotos = async (item: OrderItem, camera: boolean) => {
    const have = photos[item.id]?.length ?? 0;
    const room = MAX_PHOTOS_PER_ITEM - have;
    if (room <= 0) return;
    const fromPicker = (await pickPhotos(camera, room)).slice(0, room);
    if (!fromPicker.length) return;
    // Only an unsupported format, or a photo still over 5 MB, is refused.
    const problems = fromPicker.map(photoProblem);
    const assets = fromPicker.filter((_, n) => !problems[n]);
    const refused = problems.find((p): p is string => !!p);
    if (!assets.length) {
      if (refused) toast(refused, { important: true });
      return;
    }
    setUploading(item.id);
    const urls = (await Promise.all(assets.map(a => uploadPhoto(a)))).filter(
      (u): u is string => !!u,
    );
    setUploading(null);
    if (urls.length < assets.length)
      toast('Some photos failed to upload - please try again.', {
        important: true,
      });
    else if (refused) toast(refused, { important: true });
    setPhotos(cur => ({
      ...cur,
      [item.id]: [...(cur[item.id] ?? []), ...urls],
    }));
  };

  const send = async () => {
    setError(null);
    if (!chosen.length) return setError('Choose the items to send back.');
    if (!reason) return setError('Please choose a reason.');
    if (
      evidenceRequired &&
      chosen.some(i => (photos[i.id]?.length ?? 0) < MIN_PHOTOS_PER_ITEM)
    )
      return setError(
        `Please add ${MIN_PHOTOS_PER_ITEM} photos of every selected item: the front, the back and the tag.`,
      );
    if (!method) return setError("Please choose how you'd like your refund.");
    setBusy(true);
    const err = await submit({
      request_type: 'return',
      reason,
      additional_notes: notes.trim() || undefined,
      refund_method: method,
      evidence_video_url: video?.url ?? null,
      items: chosen.map(i => ({
        order_item_id: i.id,
        product_title: i.product_title,
        quantity: i.quantity,
        size: i.size,
        color: i.color,
        price: i.price,
        photo_urls: photos[i.id] ?? [],
        photo_url: photos[i.id]?.[0],
      })),
    });
    setBusy(false);
    if (err) return setError(err);
    toast(
      method === 'bank'
        ? `Return request submitted. Please email your bank details (account holder name, account number, bank name, IFSC code) to ${
            CONFIG.supportEmail
          } with order ${orderNumber(
            order.id,
          )}. We transfer the refund within ${BANK_REFUND_DAYS} working days after the quality check.`
        : 'Return request submitted successfully!',
      { important: true },
    );
    onClose();
  };

  return (
    <Sheet
      visible={visible}
      title="Return & Refund"
      onClose={onClose}
      scroll
      footer={
        <View>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Button
            label={busy ? 'Submitting...' : 'Request Return & Refund'}
            onPress={send}
            disabled={busy || !!uploading}
            style={styles.gapSm}
          />
        </View>
      }
    >
      <Sans style={[styles.small, styles.intro]}>
        Select items and provide a reason for your request.{' '}
        <Text style={styles.policyLink} onPress={() => setPolicy('returns')}>
          Return & Refund Policy
        </Text>
      </Sans>

      {/* Before the photos: the tag stays on, or the return can't be
          accepted (website ReturnRequestForm, on the live site). */}
      <View style={styles.tagRule}>
        <AlertTriangle size={16} color={colors.gold} strokeWidth={1.8} />
        <View style={styles.flex}>
          <Text style={styles.tagRuleHead}>Before you take the photos</Text>
          <Text style={styles.tagRuleText}>
            •{' '}
            <Text style={styles.tagRuleStrong}>
              Keep the original tag attached.
            </Text>{' '}
            Don't cut, remove or break it - items without an intact tag can't be
            accepted for return.
          </Text>
          <Text style={styles.tagRuleText}>
            • Add {MIN_PHOTOS_PER_ITEM} clear photos of every item: the{' '}
            <Text style={styles.tagRuleStrong}>front</Text>, the{' '}
            <Text style={styles.tagRuleStrong}>back</Text>, and a{' '}
            <Text style={styles.tagRuleStrong}>close-up of the tag</Text>.
          </Text>
          <Text style={styles.tagRuleText}>
            • The item must be unused, unwashed and unaltered, with its original
            packaging if you still have it.
          </Text>
          <Text style={styles.tagRuleText}>
            • Pack it the same way for the courier pickup - we check it against
            these photos.
          </Text>
        </View>
      </View>

      <Text style={styles.label}>Items</Text>
      {items.map(i => {
        const ok = allowed(i);
        const on = !!picked[i.id] && ok;
        return (
          <View key={i.id} style={styles.item}>
            <Touch
              disabled={!ok}
              style={[styles.itemHead, !ok && styles.dim]}
              onPress={() => setPicked(p => ({ ...p, [i.id]: !p[i.id] }))}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on, disabled: !ok }}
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
              <View style={styles.flex}>
                <Text style={styles.itemName} numberOfLines={2}>
                  {i.product_title}
                </Text>
                <Sans style={styles.small}>
                  {[i.size, i.color].filter(Boolean).join(' / ')} · Qty{' '}
                  {i.quantity} · {formatINR(i.price * i.quantity)}
                </Sans>
                {!ok ? (
                  <Sans style={[styles.small, styles.bad]}>
                    Non-refundable - can't be returned
                  </Sans>
                ) : null}
              </View>
            </Touch>

            {on ? (
              <View style={styles.itemBody}>
                <Text style={styles.subLabel}>
                  Photos - front, back and the tag (
                  {evidenceRequired
                    ? `${MIN_PHOTOS_PER_ITEM} required`
                    : 'optional'}
                  , up to {MAX_PHOTOS_PER_ITEM})
                </Text>
                <Sans style={styles.small}>
                  {PHOTO_FORMATS} · large photos are compressed automatically
                </Sans>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.photos}
                >
                  {(photos[i.id] ?? []).map(url => (
                    <View key={url}>
                      <Image source={{ uri: url }} style={styles.photo} />
                      <Touch
                        hitSlop={6}
                        style={styles.remove}
                        onPress={() =>
                          setPhotos(cur => ({
                            ...cur,
                            [i.id]: cur[i.id].filter(u => u !== url),
                          }))
                        }
                        accessibilityLabel="Remove photo"
                      >
                        <X size={12} color={colors.ivory} />
                      </Touch>
                    </View>
                  ))}
                  {(photos[i.id]?.length ?? 0) < MAX_PHOTOS_PER_ITEM ? (
                    <>
                      <Touch
                        style={styles.addPhoto}
                        onPress={() => addPhotos(i, true)}
                        accessibilityLabel="Take a photo"
                      >
                        <Camera size={20} color={colors.primary} />
                        <Text style={styles.addText}>Camera</Text>
                      </Touch>
                      <Touch
                        style={styles.addPhoto}
                        onPress={() => addPhotos(i, false)}
                        accessibilityLabel="Choose photos"
                      >
                        <ImagePlus size={20} color={colors.primary} />
                        <Text style={styles.addText}>Gallery</Text>
                      </Touch>
                    </>
                  ) : null}
                  {uploading === i.id ? (
                    <ActivityIndicator
                      color={colors.primary}
                      style={styles.uploading}
                    />
                  ) : null}
                </ScrollView>
              </View>
            ) : null}
          </View>
        );
      })}

      {/* One optional video per request (the website's form). */}
      <Text style={styles.label}>Video (optional)</Text>
      <Sans style={styles.small}>
        A short clip showing the issue, such as your unboxing video, helps us
        resolve it faster. One video, {VIDEO_FORMATS}, up to 50 MB.
      </Sans>
      {video ? (
        <View style={styles.videoRow}>
          <Video size={18} color={colors.primary} />
          <Text style={styles.videoText}>
            Video added{video.label ? ` · ${video.label}` : ''}
          </Text>
          <Touch
            hitSlop={8}
            onPress={() => setVideo(null)}
            accessibilityLabel="Remove video"
          >
            <X size={16} color={colors.mutedForeground} />
          </Touch>
        </View>
      ) : uploading === 'video' ? (
        <View style={styles.videoRow}>
          <ActivityIndicator color={colors.primary} />
          <Text style={styles.videoText}>Uploading video...</Text>
        </View>
      ) : (
        <View style={styles.addRow}>
          <Touch
            style={styles.addVideo}
            onPress={() => addVideo(true)}
            disabled={!!uploading}
          >
            <Camera size={16} color={colors.primary} />
            <Text style={styles.addVideoText}>Record</Text>
          </Touch>
          <Touch
            style={styles.addVideo}
            onPress={() => addVideo(false)}
            disabled={!!uploading}
          >
            <Video size={16} color={colors.primary} />
            <Text style={styles.addVideoText}>From gallery</Text>
          </Touch>
        </View>
      )}

      <Text style={styles.label}>Reason</Text>
      {customisedChosen ? (
        <Sans style={[styles.small, styles.customNote]}>
          Customised pieces can be returned only if they arrived damaged or were
          the wrong item, within 24 hours of delivery.
        </Sans>
      ) : null}
      {reasons.map(r => (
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
      <TextInput
        value={notes}
        onChangeText={setNotes}
        placeholder="Anything else we should know? (optional)"
        placeholderTextColor={colors.mutedForeground}
        multiline
        style={styles.notes}
      />

      <View style={styles.gapTop}>
        <RefundPicker
          options={choices}
          value={method}
          onChange={setMethod}
          context="return"
          orderId={order.id}
          charge={
            CHARGE_FREE_RETURN_REASONS.includes(reason) ? null : charge ?? null
          }
        />
      </View>
      {/* Customers pay nothing for the return pickup. */}
      <View style={styles.pickup}>
        <Truck size={15} color={colors.success} strokeWidth={1.8} />
        <Text style={styles.pickupText}>
          <Text style={styles.pickupStrong}>Free Pickup</Text> · The courier
          collects your piece from your address at no cost.
        </Text>
      </View>
      {/* Inside the sheet, so it opens on top of it. */}
      <LegalModal kind={policy} onClose={() => setPolicy(null)} />
    </Sheet>
  );
}

// Past these, the bank transfer is done or no longer due.
const BANK_NOTE_DONE = [
  'completed',
  'rejected',
  'cancelled',
  'qc_failed',
  'returned_to_customer',
];

// Requests already made on this order, newest first; a pending one can be withdrawn.
export function ReturnRequests({ orderId }: { orderId: string }) {
  const { data = [] } = useReturnRequests(orderId);
  const { withdraw } = useReturnActions(orderId);
  const shown = useMemo(() => data, [data]);
  if (!shown.length) return null;
  return (
    <View>
      {/* An older exchange request still shows as one. */}
      <Eyebrow style={styles.head}>Return & refund requests</Eyebrow>
      {shown.map((r: ReturnRequest) => {
        const fee = Number(r.refund_fee ?? 0) + Number(r.refund_fee_gst ?? 0);
        const net = (r.refund_amount ?? 0) - fee;
        return (
          <View key={r.id} style={styles.req}>
            <View style={styles.reqHead}>
              <Text style={styles.itemName}>
                {r.request_type === 'return' ? 'Return' : 'Exchange'}{' '}
                {orderNumber(r.id)}
              </Text>
              <Text style={styles.status}>
                {RETURN_STATUS_LABEL[r.status] ?? RETURN_STATUS_LABEL.pending}
              </Text>
            </View>
            <Sans style={styles.small}>
              {formatDateInWords(r.created_at)} · {r.reason}
            </Sans>
            {r.request_type === 'return' && r.refund_method ? (
              <Sans style={styles.small}>
                Refund to: {REFUND_METHOD_LABEL[r.refund_method]}
              </Sans>
            ) : null}
            {r.refund_method === 'bank' &&
            !BANK_NOTE_DONE.includes(r.status) ? (
              <BankDetailsNote orderRef={orderNumber(orderId)} />
            ) : null}
            <View style={styles.reqItems}>
              {(r.items ?? []).map((it, n) => {
                const photos = returnItemPhotos(it);
                return (
                  <View key={n} style={styles.reqItem}>
                    {photos[0] ? (
                      <Image
                        source={{ uri: photos[0] }}
                        style={styles.reqThumb}
                      />
                    ) : (
                      <View style={[styles.reqThumb, styles.reqThumbEmpty]} />
                    )}
                    <Sans style={[styles.small, styles.flex]}>
                      {it.product_title} · Qty {it.quantity}
                      {photos.length > 1
                        ? `  +${photos.length - 1} photos`
                        : ''}
                      {r.request_type === 'exchange' &&
                      it.exchange_to &&
                      (it.exchange_to.size || it.exchange_to.color)
                        ? ` → Exchange for: ${[
                            it.exchange_to.size,
                            it.exchange_to.color,
                          ]
                            .filter(Boolean)
                            .join(' / ')}`
                        : ''}
                    </Sans>
                  </View>
                );
              })}
              {r.evidence_video_url ? (
                <Sans style={styles.small}>Video attached</Sans>
              ) : null}
            </View>
            {r.status === 'completed' &&
            r.request_type === 'return' &&
            r.refund_amount ? (
              <Text style={styles.refunded}>
                {formatINR(net)} refunded
                {r.refund_method === 'wallet' ? ' to your wallet' : ''}
                {fee > 0 ? ` (after a ${formatINR(fee)} refund charge)` : ''}
              </Text>
            ) : null}
            {r.status === 'pending' ? (
              <Touch
                hitSlop={8}
                style={styles.withdraw}
                onPress={async () => {
                  const err = await withdraw(r.id);
                  toast(err ?? 'Return request cancelled', {
                    important: !!err,
                  });
                }}
              >
                <Text style={styles.withdrawText}>Cancel request</Text>
              </Touch>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  dim: { opacity: 0.45 },
  bad: { color: colors.destructive },
  gapSm: { marginTop: 10 },
  gapTop: { marginTop: 16 },
  head: { color: colors.foreground, marginBottom: 10 },
  error: {
    fontFamily: fonts.sansMedium,
    color: colors.destructive,
    marginTop: 10,
  },
  label: {
    fontFamily: fonts.sansMedium,
    fontSize: 12,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: colors.foreground,
    marginTop: 16,
    marginBottom: 8,
  },
  subLabel: {
    fontFamily: fonts.sansMedium,
    fontSize: 12,
    color: colors.mutedForeground,
    marginTop: 10,
    marginBottom: 6,
  },
  small: {
    fontSize: 12,
    color: colors.mutedForeground,
    marginTop: 2,
    lineHeight: 18,
  },
  intro: { marginTop: 10 },
  reqItems: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    gap: 6,
  },
  reqItem: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  reqThumb: {
    width: 32,
    height: 32,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  reqThumbEmpty: { backgroundColor: colors.background },
  tagRule: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.gold,
    backgroundColor: colors.ivory,
  },
  tagRuleHead: {
    fontFamily: fonts.sansMedium,
    fontSize: 12,
    color: colors.foreground,
    marginBottom: 4,
  },
  tagRuleText: {
    fontFamily: fonts.sans,
    fontSize: 12,
    lineHeight: 18,
    color: colors.foreground,
    marginTop: 2,
  },
  tagRuleStrong: { fontFamily: fonts.sansSemi },
  customNote: { marginBottom: 8 },
  pickup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.success,
    backgroundColor: '#E7F0E9',
  },
  pickupText: {
    flex: 1,
    fontFamily: fonts.sans,
    fontSize: 12,
    lineHeight: 18,
    color: colors.success,
  },
  pickupStrong: { fontFamily: fonts.sansSemi },
  policyLink: { color: colors.primary, textDecorationLine: 'underline' },
  videoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 8,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.ivory,
  },
  videoText: {
    flex: 1,
    fontFamily: fonts.sans,
    fontSize: 13,
    color: colors.foreground,
  },
  addRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
  addVideo: {
    flex: 1,
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.primary,
  },
  addVideoText: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: colors.primary,
  },
  item: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    paddingVertical: 10,
  },
  itemHead: { flexDirection: 'row', gap: 12 },
  itemBody: { paddingLeft: 30 },
  itemName: {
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
    marginTop: 1,
  },
  boxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  photos: { gap: 8, alignItems: 'center' },
  photo: { width: 64, height: 64, backgroundColor: colors.muted },
  remove: {
    position: 'absolute',
    top: 2,
    right: 2,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: 'rgba(27,22,19,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addPhoto: {
    width: 64,
    height: 64,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  addText: { fontFamily: fonts.sans, fontSize: 10, color: colors.primary },
  uploading: { marginLeft: 6 },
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
  notes: {
    minHeight: 70,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    padding: 10,
    marginTop: 8,
    fontFamily: fonts.sans,
    fontSize: 14,
    color: colors.foreground,
    textAlignVertical: 'top',
  },
  req: {
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  reqHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  status: {
    fontFamily: fonts.sansMedium,
    fontSize: 11,
    color: colors.primary,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  refunded: {
    fontFamily: fonts.sansMedium,
    fontSize: 12,
    color: colors.success,
    marginTop: 4,
  },
  withdraw: { alignSelf: 'flex-start', marginTop: 8 },
  withdrawText: {
    fontFamily: fonts.sansMedium,
    fontSize: 12,
    color: colors.destructive,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
});
