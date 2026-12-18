import {
  BellRing,
  Camera,
  ChevronDown,
  CircleX,
  ImagePlus,
  MapPin,
  Ruler,
  Star,
  Trash2,
  Truck,
  X,
} from 'lucide-react-native';
import { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useAddresses } from '@/lib/account';
import { useSession } from '@/lib/auth';
import {
  DeliveryEstimate,
  estimateDelivery,
  isPin,
  isSubscribedToStock,
  readLastPin,
  rememberPin,
  Review,
  subscribeToStock,
  unsubscribeFromStock,
  unitLabel,
  useReviewActions,
  useReviews,
  useSizeChart,
  visibleImages,
  usePhotosNeedApproval,
} from '@/lib/productExtras';
import { photoProblem, pickPhotos, uploadPhoto } from '@/lib/returns';
import { formatDateInWords } from '@/lib/dates';
import { toast } from '@/lib/toast';
import { useGo } from '@/navigation';
import { colors, fonts } from '@/theme';
import { Sheet } from './Listing';
import { Button, Eyebrow, Sans, Touch } from './ui';

// ---------- delivery date by pincode ----------

// A PIN code the shopper checked by hand - kept for the other products they
// open (as the website keeps it across products), and never replaced by a
// saved address that loads later.
let typedPin: string | null = null;

// "Delivery by" only, as the website's DeliveryEstimate (customers never
// see "Ships by", client 9 Dec 2026). The PIN code fills itself in: the
// customer's default saved address, else the last one checked on this
// phone; with neither, a prompt for one. The customer can still type
// another.
// soldOutMadeToOrder: the chosen size is sold out and made to order, so its
// extra days count (checked again when it changes). customised: a
// customisation is chosen, so its extra making days count too.
export function DeliveryCheck({
  vendorId,
  productId,
  soldOutMadeToOrder = false,
  customised = false,
}: {
  vendorId: string;
  productId: string;
  soldOutMadeToOrder?: boolean;
  customised?: boolean;
}) {
  const { data: addresses = [] } = useAddresses();
  const saved = addresses.find(a => a.is_default) ?? addresses[0] ?? null;
  const savedPin = saved?.pincode?.trim();
  const addressPin = isPin(savedPin) ? savedPin : null;
  const [pin, setPin] = useState('');
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<DeliveryEstimate | null>(null);
  // "vendor|product|made-to-order|pin" of the last check, so the same one
  // isn't repeated.
  const lastChecked = useRef('');
  const latestRequest = useRef(0);

  const check = async (value: string | null) => {
    if (value !== null && !isPin(value)) return;
    lastChecked.current = `${vendorId}|${productId}|${soldOutMadeToOrder}|${customised}|${
      value ?? ''
    }`;
    const request = ++latestRequest.current;
    setChecking(true);
    setResult(null);
    if (value) rememberPin(value);
    const next = await estimateDelivery(
      vendorId,
      productId,
      value,
      soldOutMadeToOrder,
      customised,
    ).catch(
      (): DeliveryEstimate => ({
        pin: value,
        available: false,
        deliveryBy: null,
      }),
    );
    // A newer check (another PIN) has started since - its answer wins.
    if (request !== latestRequest.current) return;
    setChecking(false);
    setResult(next);
  };

  // Work out the date straight away: for a PIN typed by hand, else the
  // default saved address, else the last one checked on this phone - or,
  // with none of those, ask for one. Runs again when the saved addresses
  // arrive.
  useEffect(() => {
    let alive = true;
    (async () => {
      const next = typedPin ?? addressPin ?? (await readLastPin());
      if (!alive) return;
      if (next) setPin(next);
      if (
        lastChecked.current !==
        `${vendorId}|${productId}|${soldOutMadeToOrder}|${customised}|${
          next ?? ''
        }`
      )
        check(next);
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addressPin, vendorId, productId, soldOutMadeToOrder, customised]);

  const submit = (value: string) => {
    if (!isPin(value)) return;
    typedPin = value;
    check(value);
  };

  return (
    <View>
      <View style={styles.pinRow}>
        <MapPin size={17} color={colors.mutedForeground} />
        <TextInput
          value={pin}
          onChangeText={t => {
            const v = t.replace(/\D/g, '').slice(0, 6);
            setPin(v);
            if (v.length === 6) submit(v);
          }}
          onSubmitEditing={() => submit(pin)}
          keyboardType="number-pad"
          maxLength={6}
          placeholder="Enter delivery pincode"
          placeholderTextColor={colors.mutedForeground}
          style={styles.pinInput}
          accessibilityLabel="Delivery pincode"
        />
        <Touch
          hitSlop={8}
          onPress={() => submit(pin)}
          disabled={pin.length !== 6 || checking}
        >
          {checking ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <Text style={[styles.pinCheck, pin.length !== 6 && styles.muted]}>
              Check
            </Text>
          )}
        </Touch>
      </View>
      {addressPin && pin === addressPin ? (
        <Sans style={styles.small}>
          Your saved address{saved?.city ? ` · ${saved.city}` : ''}
        </Sans>
      ) : null}
      {result ? (
        result.pin === null ? (
          // No PIN code yet: a prompt for the delivery date.
          <View style={[styles.dates, styles.dateLine]}>
            <Truck size={16} color={colors.mutedForeground} />
            <Sans style={[styles.flex1, styles.muted]}>
              Enter your PIN code for the delivery date
            </Sans>
          </View>
        ) : result.available && result.deliveryBy ? (
          <View style={styles.dates}>
            <View style={styles.dateLine}>
              <Truck size={16} color={colors.success} />
              <Sans style={[styles.flex1, styles.good]}>
                Delivery by{' '}
                <Text style={styles.strong}>{result.deliveryBy}</Text>
              </Sans>
            </View>
          </View>
        ) : (
          <View style={[styles.dates, styles.dateLine]}>
            <CircleX size={16} color={colors.mutedForeground} />
            <Sans style={[styles.flex1, styles.muted]}>
              Not deliverable to this pincode
            </Sans>
          </View>
        )
      ) : null}
    </View>
  );
}

// ---------- notify me when back in stock ----------

export function NotifyMe({ productId }: { productId: string }) {
  const user = useSession(st => st.user);
  const [email, setEmail] = useState(user?.email ?? '');
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user)
      isSubscribedToStock(productId, user.email ?? '').then(setSubscribed);
  }, [productId, user]);

  // Tap to stop the alert (signed in, website StockNotificationButton).
  const unsubscribe = async () => {
    setBusy(true);
    const err = await unsubscribeFromStock(productId);
    setBusy(false);
    if (err) return toast(err, { important: true });
    setSubscribed(false);
    toast('Unsubscribed from stock notifications');
  };

  const submit = async () => {
    const e = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))
      return setError('Enter a valid email address.');
    setBusy(true);
    const err = await subscribeToStock(productId, e);
    setBusy(false);
    if (err) return setError(err);
    setSubscribed(true);
    toast("You'll be notified when this product is back in stock!", {
      important: true,
    });
  };

  if (subscribed) {
    return (
      <Touch
        style={styles.notifyDone}
        disabled={!user || busy}
        onPress={unsubscribe}
        accessibilityRole="button"
        accessibilityHint={user ? 'Stops the alert' : undefined}
      >
        <BellRing size={17} color={colors.success} />
        <View style={styles.flex1}>
          <Sans>You'll be notified when back in stock.</Sans>
          {user ? (
            <Sans style={styles.muted}>Tap to stop the alert.</Sans>
          ) : null}
        </View>
      </Touch>
    );
  }
  return (
    <View>
      <Eyebrow style={styles.head}>Notify me when it's back</Eyebrow>
      <View style={styles.pinRow}>
        <TextInput
          value={email}
          onChangeText={t => {
            setEmail(t);
            setError(null);
          }}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="Your email"
          placeholderTextColor={colors.mutedForeground}
          style={styles.pinInput}
        />
        <Touch hitSlop={8} onPress={submit} disabled={busy}>
          <Text style={styles.pinCheck}>{busy ? '...' : 'Notify me'}</Text>
        </Touch>
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

// ---------- size guide ----------

export function SizeGuideLink({
  categoryId,
  vendorId,
}: {
  categoryId: string | null;
  vendorId: string | null;
}) {
  const { data: chart } = useSizeChart(categoryId, vendorId);
  const [open, setOpen] = useState(false);
  if (!chart) return null;
  return (
    <>
      <Touch hitSlop={8} onPress={() => setOpen(true)} style={styles.inline}>
        <Ruler size={15} color={colors.primary} />
        <Text style={styles.link}>Size guide</Text>
      </Touch>
      <Sheet
        visible={open}
        title={chart.name ? `Size guide · ${chart.name}` : 'Size guide'}
        onClose={() => setOpen(false)}
        scroll
      >
        <Sans style={styles.small}>
          Garment measurements in {unitLabel(chart.unit)}.
        </Sans>
        {/* One row per size (XS to 6XL) - fits a phone without sideways
            scrolling; the website shows the same table turned round. */}
        <ScrollView horizontal style={styles.gapSm}>
          <View>
            <View style={styles.tr}>
              <Text style={[styles.th, styles.firstCol]}>Size</Text>
              {chart.rows.map(r => (
                <Text key={r.name} style={styles.th}>
                  {r.name}
                </Text>
              ))}
            </View>
            {chart.sizes.map(size => (
              <View key={size} style={styles.tr}>
                <Text style={[styles.td, styles.firstCol, styles.strong]}>
                  {size}
                </Text>
                {chart.rows.map(r => (
                  <Text key={r.name} style={styles.td}>
                    {String(r.values[size] ?? '').trim() || '–'}
                  </Text>
                ))}
              </View>
            ))}
          </View>
        </ScrollView>
        {chart.howToMeasureImageUrl || chart.rows.some(r => r.hint) ? (
          <View style={styles.howTo}>
            <Text style={styles.howToTitle}>How to measure</Text>
            {chart.howToMeasureImageUrl ? (
              <MeasurePicture
                uri={chart.howToMeasureImageUrl}
                label={`How to measure · ${chart.name}`}
              />
            ) : null}
            {chart.rows
              .filter(r => r.hint)
              .map(r => (
                <Sans key={r.name} style={styles.howToLine}>
                  <Text style={styles.howToName}>{r.name}:</Text> {r.hint}
                </Sans>
              ))}
          </View>
        ) : null}
      </Sheet>
    </>
  );
}

// The category's "How to measure" drawing, full width at its own shape
// (website SizeGuideModal, client 8 Dec 2026).
function MeasurePicture({ uri, label }: { uri: string; label: string }) {
  const [ratio, setRatio] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    Image.getSize(
      uri,
      (w, h) => live && h > 0 && setRatio(w / h),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [uri]);
  if (failed) return null;
  return (
    <Image
      source={{ uri }}
      accessibilityLabel={label}
      resizeMode="contain"
      onError={() => setFailed(true)}
      style={[styles.measurePicture, { aspectRatio: ratio ?? 3 / 4 }]}
    />
  );
}

// ---------- reviews ----------

function Stars({
  value,
  size = 14,
  onPick,
}: {
  value: number;
  size?: number;
  onPick?: (n: number) => void;
}) {
  return (
    <View style={styles.stars}>
      {[1, 2, 3, 4, 5].map(n => (
        <Touch
          key={n}
          disabled={!onPick}
          hitSlop={4}
          onPress={() => onPick?.(n)}
          accessibilityLabel={`${n} stars`}
        >
          <Star
            size={size}
            color={colors.gold}
            fill={n <= Math.round(value) ? colors.gold : 'transparent'}
          />
        </Touch>
      ))}
    </View>
  );
}

export function useRatingSummary(productId: string) {
  const { data = [] } = useReviews(productId);
  return useMemo(() => {
    const shown = data.filter(r => r.is_approved);
    const avg = shown.length
      ? shown.reduce((s, r) => s + r.rating, 0) / shown.length
      : 0;
    return { count: shown.length, avg };
  }, [data]);
}

export function RatingLine({ productId }: { productId: string }) {
  const { count, avg } = useRatingSummary(productId);
  if (!count) return null;
  return (
    <View style={[styles.inline, styles.gapSm]}>
      <Stars value={avg} />
      <Sans style={styles.small}>
        {avg.toFixed(1)} ({count} {count === 1 ? 'review' : 'reviews'})
      </Sans>
    </View>
  );
}

const MAX_REVIEW_PHOTOS = 5;

export function Reviews({ productId }: { productId: string }) {
  const go = useGo();
  const user = useSession(st => st.user);
  const { data = [], isLoading } = useReviews(productId);
  const { save, remove } = useReviewActions(productId);
  const [editing, setEditing] = useState<Review | 'new' | null>(null);
  const [form, setForm] = useState({ rating: 0, title: '', review_text: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Approved reviews for everyone; your own even while it waits for approval.
  const list = data.filter(r => r.is_approved || r.user_id === user?.id);
  // Ten first; every review on request (the website lists them all).
  const [allReviews, setAllReviews] = useState(false);
  // Up to 5 photos with a review, uploaded as they're picked (website
  // ProductReviews).
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const { data: photosNeedApproval = true } = usePhotosNeedApproval();
  const addPhotos = async (fromCamera: boolean) => {
    const room = MAX_REVIEW_PHOTOS - photos.length;
    if (room <= 0) return;
    const picked = (await pickPhotos(fromCamera, room)).slice(0, room);
    if (!picked.length) return;
    setUploading(true);
    const urls: string[] = [];
    for (const asset of picked) {
      const problem = photoProblem(asset);
      if (problem) {
        toast(problem, { important: true });
        continue;
      }
      const url = await uploadPhoto(asset, 'reviews');
      if (url) urls.push(url);
      else toast("Couldn't upload a photo. Please try again.");
    }
    setUploading(false);
    setPhotos(p => [...p, ...urls].slice(0, MAX_REVIEW_PHOTOS));
  };
  const mine = data.find(r => r.user_id === user?.id);
  const approved = data.filter(r => r.is_approved);
  const avg = approved.length
    ? approved.reduce((s, r) => s + r.rating, 0) / approved.length
    : 0;
  const dist = [5, 4, 3, 2, 1].map(n => ({
    n,
    c: approved.filter(r => r.rating === n).length,
  }));

  const open = (r: Review | 'new') => {
    if (!user) return go('/signin');
    setEditing(r);
    setError(null);
    setPhotos([]);
    setForm(
      r === 'new'
        ? { rating: 0, title: '', review_text: '' }
        : {
            rating: r.rating,
            title: r.title ?? '',
            review_text: r.review_text ?? '',
          },
    );
  };

  const submit = async () => {
    if (!form.rating) return setError('Please choose a star rating.');
    setBusy(true);
    if (uploading) return setError('Please wait for the photos to upload.');
    const err = await save(
      form,
      editing && editing !== 'new' ? editing.id : undefined,
      photos,
    );
    setBusy(false);
    if (err) return setError(err);
    setEditing(null);
    toast(
      editing === 'new' ? 'Thanks! Your review is posted.' : 'Review updated!',
      { important: true },
    );
  };

  return (
    <View>
      <View style={styles.reviewHead}>
        <Eyebrow style={styles.head}>Ratings & reviews</Eyebrow>
        <Touch hitSlop={8} onPress={() => open(mine ?? 'new')}>
          <Text style={styles.link}>
            {mine ? 'Edit your review' : 'Write a review'}
          </Text>
        </Touch>
      </View>
      {isLoading ? <ActivityIndicator color={colors.primary} /> : null}
      {approved.length ? (
        <View style={styles.summary}>
          <View style={styles.avgBox}>
            <Text style={styles.avg}>{avg.toFixed(1)}</Text>
            <Stars value={avg} />
            <Sans style={styles.small}>{approved.length} reviews</Sans>
          </View>
          <View style={styles.flex1}>
            {dist.map(({ n, c }) => (
              <View key={n} style={styles.distRow}>
                <Text style={styles.distLabel}>{n}</Text>
                <View style={styles.bar}>
                  <View
                    style={[
                      styles.barFill,
                      { width: `${(c / approved.length) * 100}%` },
                    ]}
                  />
                </View>
                <Text style={styles.distLabel}>{c}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : !isLoading ? (
        <Sans style={styles.small}>
          No reviews yet. Be the first to review this piece.
        </Sans>
      ) : null}

      {(allReviews ? list : list.slice(0, 10)).map(r => (
        <View key={r.id} style={styles.review}>
          <View style={styles.inline}>
            <Stars value={r.rating} size={12} />
            {r.is_verified_purchase ? (
              <Text style={styles.verified}>Verified purchase</Text>
            ) : null}
            {!r.is_approved ? (
              <Text style={styles.pending}>Awaiting approval</Text>
            ) : null}
          </View>
          {r.title ? <Text style={styles.reviewTitle}>{r.title}</Text> : null}
          {r.review_text ? (
            <Sans style={styles.reviewText}>{r.review_text}</Sans>
          ) : null}
          {visibleImages(r, user?.id ?? null).length ? (
            <View style={styles.photos}>
              {visibleImages(r, user?.id ?? null).map(i => (
                <Image
                  key={i.id}
                  source={{ uri: i.url }}
                  style={styles.photo}
                />
              ))}
            </View>
          ) : null}
          <View style={styles.reviewFoot}>
            <Sans style={styles.small}>{formatDateInWords(r.created_at)}</Sans>
            {r.user_id === user?.id ? (
              <Touch
                hitSlop={8}
                onPress={async () => {
                  const err = await remove(r.id);
                  toast(err ?? 'Review deleted', { important: !!err });
                }}
                accessibilityLabel="Delete my review"
              >
                <Trash2 size={15} color={colors.mutedForeground} />
              </Touch>
            ) : null}
          </View>
        </View>
      ))}
      {!allReviews && list.length > 10 ? (
        <Button
          label={`Show all ${list.length} reviews`}
          variant="outline"
          onPress={() => setAllReviews(true)}
          style={styles.allReviews}
        />
      ) : null}

      <Sheet
        visible={editing !== null}
        title={editing === 'new' ? 'Write a review' : 'Edit your review'}
        onClose={() => setEditing(null)}
      >
        <Text style={styles.label}>Your rating</Text>
        <Stars
          value={form.rating}
          size={30}
          onPick={n => setForm(f => ({ ...f, rating: n }))}
        />
        <Text style={styles.label}>Title (optional)</Text>
        <TextInput
          value={form.title}
          onChangeText={t => setForm(f => ({ ...f, title: t }))}
          maxLength={100}
          style={styles.input}
        />
        <Text style={styles.label}>Your review (optional)</Text>
        <TextInput
          value={form.review_text}
          onChangeText={t => setForm(f => ({ ...f, review_text: t }))}
          multiline
          maxLength={2000}
          style={[styles.input, styles.textarea]}
        />
        <Text style={styles.label}>Photos (optional)</Text>
        <Sans style={styles.small}>
          Share how it looks after it arrived or when you wore it - up to{' '}
          {MAX_REVIEW_PHOTOS} photos.
          {photosNeedApproval
            ? ' Photos appear once our team approves them.'
            : ''}
        </Sans>
        <View style={[styles.photos, styles.gapSm]}>
          {photos.map(url => (
            <View key={url}>
              <Image source={{ uri: url }} style={styles.photo} />
              <Touch
                hitSlop={8}
                style={styles.photoRemove}
                onPress={() => setPhotos(p => p.filter(u => u !== url))}
                accessibilityLabel="Remove photo"
              >
                <X size={12} color={colors.ivory} />
              </Touch>
            </View>
          ))}
          {photos.length < MAX_REVIEW_PHOTOS ? (
            <>
              <Touch
                style={styles.photoAdd}
                disabled={uploading}
                onPress={() => addPhotos(false)}
                accessibilityLabel="Add photos"
              >
                {uploading ? (
                  <ActivityIndicator color={colors.primary} />
                ) : (
                  <ImagePlus size={20} color={colors.foreground} />
                )}
              </Touch>
              <Touch
                style={styles.photoAdd}
                disabled={uploading}
                onPress={() => addPhotos(true)}
                accessibilityLabel="Take a photo"
              >
                <Camera size={20} color={colors.foreground} />
              </Touch>
            </>
          ) : null}
        </View>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Button
          label={busy ? 'Saving...' : 'Submit review'}
          onPress={submit}
          disabled={busy}
          style={styles.gapTop}
        />
      </Sheet>
    </View>
  );
}

// ---------- expandable info section ----------

export function Accordion({
  title,
  children,
  startOpen,
}: {
  title: string;
  children: ReactNode;
  startOpen?: boolean;
}) {
  const [open, setOpen] = useState(!!startOpen);
  return (
    <View style={styles.acc}>
      <Touch
        style={styles.accHead}
        onPress={() => setOpen(v => !v)}
        accessibilityState={{ expanded: open }}
      >
        <Eyebrow style={styles.accTitle}>{title}</Eyebrow>
        <ChevronDown
          size={18}
          color={colors.foreground}
          style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}
        />
      </Touch>
      {open ? <View style={styles.accBody}>{children}</View> : null}
    </View>
  );
}

export function InfoRow({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex1: { flex: 1 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  gapSm: { marginTop: 8 },
  gapTop: { marginTop: 16 },
  head: { color: colors.foreground, marginBottom: 10 },
  small: {
    fontSize: 12,
    color: colors.mutedForeground,
    marginTop: 6,
    lineHeight: 18,
  },
  muted: { color: colors.mutedForeground },
  allReviews: { marginTop: 12 },
  good: { color: colors.success },
  dates: { marginTop: 10, gap: 6 },
  dateLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  strong: { fontFamily: fonts.sansSemi },
  link: { fontFamily: fonts.sansMedium, fontSize: 13, color: colors.primary },
  error: {
    fontFamily: fonts.sansMedium,
    color: colors.destructive,
    marginTop: 8,
  },
  pinRow: {
    height: 46,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    backgroundColor: colors.background,
  },
  pinInput: {
    flex: 1,
    fontFamily: fonts.sans,
    fontSize: 15,
    color: colors.foreground,
    paddingVertical: 0,
  },
  pinCheck: {
    fontFamily: fonts.sansMedium,
    fontSize: 12,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    color: colors.primary,
  },
  notifyDone: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  tr: {
    flexDirection: 'row',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  th: {
    width: 92,
    paddingVertical: 10,
    fontFamily: fonts.sansSemi,
    fontSize: 12,
    color: colors.foreground,
    textAlign: 'center',
  },
  td: {
    width: 92,
    paddingVertical: 10,
    fontFamily: fonts.sans,
    fontSize: 13,
    color: colors.foreground,
    textAlign: 'center',
  },
  firstCol: { width: 60, textAlign: 'left' },
  howTo: {
    marginTop: 16,
    padding: 14,
    backgroundColor: colors.background,
    borderRadius: 6,
  },
  howToTitle: {
    fontFamily: fonts.sansMedium,
    fontSize: 14,
    color: colors.foreground,
    marginBottom: 6,
  },
  howToLine: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.mutedForeground,
    marginTop: 2,
  },
  howToName: { fontFamily: fonts.sansMedium, color: colors.foreground },
  measurePicture: {
    width: '100%',
    marginTop: 4,
    marginBottom: 10,
    borderRadius: 6,
    backgroundColor: '#FFFFFF',
  },
  stars: { flexDirection: 'row', gap: 2 },
  reviewHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
  },
  summary: {
    flexDirection: 'row',
    gap: 18,
    alignItems: 'center',
    marginBottom: 8,
  },
  avgBox: { alignItems: 'center', gap: 4 },
  avg: { fontFamily: fonts.serif, fontSize: 36, color: colors.foreground },
  distRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginVertical: 2,
  },
  distLabel: {
    width: 18,
    fontFamily: fonts.sans,
    fontSize: 12,
    color: colors.mutedForeground,
    textAlign: 'center',
  },
  bar: { flex: 1, height: 6, backgroundColor: colors.muted },
  barFill: { height: 6, backgroundColor: colors.gold },
  review: {
    paddingVertical: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  verified: {
    fontFamily: fonts.sansMedium,
    fontSize: 11,
    color: colors.success,
    marginLeft: 6,
  },
  pending: {
    fontFamily: fonts.sansMedium,
    fontSize: 11,
    color: colors.gold,
    marginLeft: 6,
  },
  reviewTitle: {
    fontFamily: fonts.sansSemi,
    fontSize: 14,
    color: colors.foreground,
    marginTop: 6,
  },
  reviewText: { lineHeight: 21, marginTop: 4 },
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  photo: { width: 64, height: 64, backgroundColor: colors.muted },
  photoAdd: {
    width: 64,
    height: 64,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoRemove: {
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
  reviewFoot: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  label: {
    fontFamily: fonts.sansMedium,
    fontSize: 12,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: colors.foreground,
    marginTop: 14,
    marginBottom: 8,
  },
  input: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    paddingHorizontal: 12,
    fontFamily: fonts.sans,
    fontSize: 15,
    color: colors.foreground,
  },
  textarea: { minHeight: 100, textAlignVertical: 'top', paddingTop: 10 },
  acc: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  accHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 14,
  },
  accTitle: { color: colors.foreground },
  accBody: { paddingBottom: 14 },
  infoRow: { paddingVertical: 6 },
  infoLabel: {
    fontFamily: fonts.sans,
    fontSize: 12,
    color: colors.mutedForeground,
  },
  infoValue: {
    fontFamily: fonts.sans,
    fontSize: 13,
    color: colors.foreground,
    marginTop: 2,
    lineHeight: 19,
  },
});
