import { useIsFocused } from '@react-navigation/native';
import {
  ArrowRight,
  BadgeCheck,
  Lock,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react-native';
import { useCallback, useRef, useState } from 'react';
import {
  FlatList,
  Image,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  ListViewToken,
} from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import Video from 'react-native-video';
import { OCCASIONS, PROMISES } from '@/content/storefront';
import {
  categoryCover,
  displayPrice,
  Product,
  useCategories,
  useStoreCards,
  useStoreHome,
  useStoreSummary,
  useVisitOrder,
} from '@/lib/catalog';
import { formatINR } from '@/lib/format';
import { useRecentActions, useRecentIds } from '@/lib/recentlyViewed';
import { useGo } from '@/navigation';
import { colors, fonts } from '@/theme';
import { ProductRail } from './ProductLists';
import { Eyebrow, JaalPattern, Placeholder, Sans, Serif, Touch } from './ui';

const SIDE = 16;
const GAP = 12;
const NONE: Product[] = [];

// ---------- "For every occasion" (the website's OccasionSplit) ----------

// Copy on top, four occasion tiles below (two per row). Each tile shows a
// random piece of its category from the home call, and only tiles whose
// category has a piece for sale (an empty one would open a "0 pieces" page).
// Nothing until categories, counts and the home call have all loaded, so a
// tile doesn't swap its picture after showing.
export function OccasionSplit() {
  const go = useGo();
  const { width } = useWindowDimensions();
  const categories = useCategories();
  const summary = useStoreSummary();
  const home = useStoreHome();
  if (!categories.isSuccess || !summary.isSuccess || home.isPending)
    return null;
  const tiles = OCCASIONS.map(o => ({
    ...o,
    category: categories.data.find(c => c.slug === o.categorySlug),
  })).filter(
    t =>
      t.category &&
      (summary.data.categories.get(t.category.id)?.pieces ?? 0) > 0,
  );
  if (tiles.length === 0) return null;
  const tileWidth = (width - SIDE * 2 - GAP) / 2;

  return (
    <View style={styles.occasion}>
      <Eyebrow style={{ color: colors.gold }}>For every occasion</Eyebrow>
      <Serif style={styles.occasionTitle}>
        Dressed for <Text style={styles.accent}>every moment</Text>
      </Serif>
      <Sans style={styles.occasionText}>
        From the haldi to the reception, from office Mondays to festive evenings
        - find the piece that fits the moment.
      </Sans>
      <View style={styles.tiles}>
        {tiles.map(t => {
          const src =
            home.data?.covers[t.category!.id] ??
            categoryCover(t.category!, summary.data);
          return (
            <Touch
              key={t.label}
              style={{ width: tileWidth }}
              onPress={() => go(`/category/${t.categorySlug}`)}
              accessibilityRole="link"
              accessibilityLabel={`${t.label}: ${t.blurb}`}
            >
              <View style={[styles.tilePhoto, { height: tileWidth * (4 / 3) }]}>
                {src ? (
                  <Image
                    source={{ uri: src }}
                    style={StyleSheet.absoluteFill}
                    resizeMode="cover"
                  />
                ) : (
                  <Placeholder label={t.label.charAt(0)} />
                )}
              </View>
              <Text style={styles.tileLabel}>{t.label}</Text>
              <Sans style={styles.tileBlurb}>{t.blurb}</Sans>
            </Touch>
          );
        })}
      </View>
      <Touch
        style={styles.outline}
        onPress={() => go('/category/all')}
        accessibilityRole="link"
      >
        <Text style={styles.outlineText}>Explore all</Text>
        <ArrowRight size={14} color={colors.foreground} />
      </Touch>
    </View>
  );
}

// ---------- "Watch & shop" (the website's VideoReels) ----------

// Product videos as vertical reels: up to 10, a random pick of the approved
// ones made by the database, in a new order on each visit to Home. Hidden
// until products have approved videos. Muted and looping like the website;
// to save data and battery only the reels fully on screen play (and only
// while this part of Home is on screen and Home is the open page) - the
// others show their first photo.
export function VideoReels({ inView }: { inView: boolean }) {
  const go = useGo();
  const focused = useIsFocused();
  const { width } = useWindowDimensions();
  const home = useStoreHome();
  const reels = useVisitOrder(home.data?.reels ?? NONE);
  const [visible, setVisible] = useState<Set<string>>(new Set());
  // FlatList wants the same callback for its whole life.
  const onViewable = useRef(
    ({ viewableItems }: { viewableItems: ListViewToken[] }) =>
      setVisible(new Set(viewableItems.map(v => (v.item as Product).id))),
  ).current;
  const viewability = useRef({ itemVisiblePercentThreshold: 70 }).current;
  const renderReel = useCallback(
    ({ item }: { item: Product }) => (
      <Reel
        product={item}
        width={Math.min(260, width * 0.62)}
        playing={inView && focused && visible.has(item.id)}
        onPress={() => go(`/product/${item.id}`)}
      />
    ),
    [go, width, inView, focused, visible],
  );
  if (reels.length === 0) return null;

  return (
    <View style={styles.reels}>
      <View style={{ paddingHorizontal: SIDE }}>
        <Eyebrow style={{ color: colors.gold }}>Watch & shop</Eyebrow>
        <Serif style={[styles.occasionTitle, { color: colors.ivory }]}>
          See it{' '}
          <Text style={[styles.accent, { color: colors.ivory }]}>
            in motion
          </Text>
        </Serif>
        <Sans style={styles.reelsText}>
          Watch the drape, the fall and the shine before you buy - every video
          is from the boutique itself.
        </Sans>
      </View>
      <FlatList
        horizontal
        data={reels}
        keyExtractor={p => p.id}
        renderItem={renderReel}
        extraData={visible}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: GAP, paddingHorizontal: SIDE }}
        snapToInterval={Math.min(260, width * 0.62) + GAP}
        decelerationRate="fast"
        onViewableItemsChanged={onViewable}
        viewabilityConfig={viewability}
        initialNumToRender={2}
      />
    </View>
  );
}

function Reel({
  product,
  width,
  playing,
  onPress,
}: {
  product: Product;
  width: number;
  playing: boolean;
  onPress: () => void;
}) {
  const [failed, setFailed] = useState(false);
  const poster = product.images[0];
  return (
    <Touch
      style={[styles.reel, { width, height: width * (16 / 9) }]}
      onPress={onPress}
      accessibilityRole="link"
      accessibilityLabel={`${product.name}, video. Shop now`}
    >
      {poster ? (
        <Image
          source={{ uri: poster }}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
        />
      ) : null}
      {/* Mounted only while it plays: a paused player per reel would hold
          memory for nothing. The photo underneath shows until the first
          frame. */}
      {playing && product.video_url && !failed ? (
        <Video
          source={{ uri: product.video_url }}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
          muted
          repeat
          disableFocus
          playInBackground={false}
          shutterColor="transparent"
          onError={() => setFailed(true)}
        />
      ) : null}
      <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs>
          <LinearGradient id={`reel-${product.id}`} x1="0" y1="1" x2="0" y2="0">
            <Stop offset="0" stopColor={colors.ink} stopOpacity={0.8} />
            <Stop offset="0.5" stopColor={colors.ink} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#reel-${product.id})`} />
      </Svg>
      <View style={styles.reelText} pointerEvents="none">
        {product.vendor?.name ? (
          <Eyebrow style={styles.reelVendor} numberOfLines={1}>
            {product.vendor.name}
          </Eyebrow>
        ) : null}
        <Serif style={styles.reelName} numberOfLines={1}>
          {product.name}
        </Serif>
        <View style={styles.reelRow}>
          {/* The price the product page opens on, as on its card. */}
          <Sans style={styles.reelPrice}>
            {formatINR(displayPrice(product))}
          </Sans>
          <Text style={styles.shopNow}>Shop now</Text>
        </View>
      </View>
    </Touch>
  );
}

// ---------- "The AllBoutiqs promise" (the website's PromiseBand) ----------

const PROMISE_ICONS = {
  verified: BadgeCheck,
  quality: ShieldCheck,
  returns: RotateCcw,
  secure: Lock,
} as const;

// What every order gets, on a deep maroon band with the website's faint gold
// jaal: heading, the gold ornament, then the four promises two per row (the
// website shows them four across on a wide screen, two on a tablet).
export function PromiseBand() {
  const { width } = useWindowDimensions();
  const cell = (width - SIDE * 2 - GAP) / 2;
  return (
    <View style={styles.promise}>
      <JaalPattern />
      <View style={styles.promiseHead}>
        <Eyebrow style={{ color: colors.gold }}>Shop with confidence</Eyebrow>
        <Serif style={[styles.occasionTitle, styles.promiseTitle]}>
          The AllBoutiqs{' '}
          <Text style={[styles.accent, { color: colors.gold }]}>promise</Text>
        </Serif>
        <Ornament />
      </View>
      <View style={styles.promiseGrid}>
        {PROMISES.map(p => {
          const Icon = PROMISE_ICONS[p.icon];
          return (
            <View
              key={p.title}
              style={[styles.promiseItem, { width: cell }]}
              accessible
              accessibilityLabel={`${p.title}. ${p.text}`}
            >
              <View style={styles.promiseIcon}>
                <Icon size={22} color={colors.gold} strokeWidth={1.4} />
              </View>
              <Serif style={styles.promiseName}>{p.title}</Serif>
              <Sans style={styles.promiseText}>{p.text}</Sans>
            </View>
          );
        })}
      </View>
    </View>
  );
}

// The website's Ornament: a fine gold rule with a small lozenge in the middle.
function Ornament() {
  return (
    <View
      style={styles.ornament}
      importantForAccessibility="no-hide-descendants"
    >
      <View style={styles.ornamentRule} />
      <Svg width={14} height={14} viewBox="0 0 14 14">
        <Path
          d="M7 0.8 L13.2 7 L7 13.2 L0.8 7 Z"
          stroke={colors.gold}
          strokeWidth={1}
          fill="none"
        />
        <Path d="M7 4.2 L9.8 7 L7 9.8 L4.2 7 Z" fill={colors.gold} />
      </Svg>
      <View style={styles.ornamentRule} />
    </View>
  );
}

// ---------- "Recently viewed" (the website's RecentlyViewedProducts) ----------

// The pieces last opened on this phone, with today's name, price and photo
// from the database; ones no longer on sale are left out. Only shown once
// the shopper has looked at something.
// excludeId: the product page leaves out the piece on screen.
export function RecentlyViewedRail({ excludeId }: { excludeId?: string } = {}) {
  const ids = useRecentIds().filter(id => id !== excludeId);
  const { clear } = useRecentActions();
  const { data: cards = NONE } = useStoreCards(ids);
  const byId = new Map(cards.map(p => [p.id, p]));
  const products = ids
    .map(id => byId.get(id))
    .filter((p): p is Product => !!p)
    .slice(0, 10);
  if (products.length === 0) return null;
  return (
    <ProductRail
      eyebrowText="For you"
      title="Recently"
      accent="viewed"
      products={products}
      action="Clear"
      onAction={clear}
    />
  );
}

const styles = StyleSheet.create({
  occasion: {
    backgroundColor: colors.ivory,
    paddingHorizontal: SIDE,
    paddingVertical: 32,
  },
  occasionTitle: { fontSize: 30, lineHeight: 36, marginTop: 8 },
  accent: { fontFamily: fonts.serifItalic, color: colors.primary },
  occasionText: {
    marginTop: 12,
    fontSize: 14,
    lineHeight: 22,
    color: colors.mutedForeground,
  },
  tiles: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: GAP,
    rowGap: 20,
    marginTop: 24,
  },
  tilePhoto: { overflow: 'hidden', backgroundColor: colors.background },
  tileLabel: {
    marginTop: 12,
    fontFamily: fonts.sansMedium,
    fontSize: 11,
    letterSpacing: 2.2,
    textTransform: 'uppercase',
    color: colors.foreground,
  },
  tileBlurb: { marginTop: 4, fontSize: 13, color: colors.mutedForeground },
  outline: {
    marginTop: 26,
    height: 46,
    alignSelf: 'flex-start',
    paddingHorizontal: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: colors.foreground,
  },
  outlineText: {
    fontFamily: fonts.sansMedium,
    fontSize: 11,
    letterSpacing: 2.2,
    textTransform: 'uppercase',
    color: colors.foreground,
  },
  reels: { backgroundColor: colors.ink, paddingVertical: 32, gap: 22 },
  reelsText: {
    marginTop: 12,
    fontSize: 14,
    lineHeight: 22,
    color: 'rgba(252,251,248,0.7)',
  },
  reel: { overflow: 'hidden', backgroundColor: colors.maroonDeep },
  reelText: { position: 'absolute', left: 14, right: 14, bottom: 14 },
  reelVendor: { color: 'rgba(252,251,248,0.7)' },
  reelName: { color: colors.ivory, fontSize: 18, marginTop: 4 },
  reelPrice: { color: colors.ivory, fontSize: 14 },
  reelRow: {
    marginTop: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  shopNow: {
    fontFamily: fonts.sansMedium,
    fontSize: 10,
    letterSpacing: 2,
    textTransform: 'uppercase',
    color: colors.gold,
  },
  promise: {
    backgroundColor: colors.maroonDeep,
    paddingHorizontal: SIDE,
    paddingVertical: 40,
    overflow: 'hidden',
  },
  promiseHead: { alignItems: 'center', marginBottom: 32 },
  promiseTitle: { color: colors.ivory, textAlign: 'center' },
  promiseGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: GAP,
    rowGap: 32,
  },
  promiseItem: { alignItems: 'center' },
  promiseIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: 'rgba(181,138,74,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  promiseName: {
    color: colors.ivory,
    fontSize: 18,
    lineHeight: 24,
    textAlign: 'center',
  },
  promiseText: {
    marginTop: 6,
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
    color: 'rgba(252,251,248,0.7)',
  },
  ornament: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 20,
  },
  ornamentRule: {
    width: 48,
    height: 1,
    backgroundColor: colors.gold,
    opacity: 0.6,
  },
});
