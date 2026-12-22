import { ChevronRight, Play, Star } from 'lucide-react-native';
import { useState } from 'react';
import {
  Image,
  ImageStyle,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  TextStyle,
  useWindowDimensions,
  View,
  ViewStyle,
} from 'react-native';
import {
  GoogleReview,
  GoogleReviews as GoogleReviewsData,
} from '@/lib/catalog';
import { timeAgo } from '@/lib/dates';
import {
  googlePhotoUrl,
  ratingWord,
  reviewCount,
  useGoogleRating,
  useGoogleReviews,
} from '@/lib/googleReviews';
import { colors, fonts } from '@/theme';
import { GoogleIcon } from './BrandIcons';
import { PhotoViewer } from './PhotoViewer';
import { VideoViewer } from './ProductVideo';
import { Sans, SectionHeader, Serif, Touch } from './ui';

// AllBoutiqs' Google reviews, as on the website (Stage-allboutiqs.com-Main,
// 18-22 Dec 2026): Google's own look - the "G", "Google" in its colours,
// yellow stars, a "Google Reviews" badge and "Posted on Google" on every
// card - so shoppers see at once that these are Google reviews (client,
// 19 Dec 2026). Everything here is hidden until there are reviews.
//
// - Home: a thin "Rated 4.9 on Google" strip under the banner that scrolls
//   down to the "Loved by our customers" section.
// - Product page: "AllBoutiqs is rated 4.9 on Google" under the choices
//   (where the website has it under Buy Now), which scrolls down to the same
//   section on the product page (website 9bd22fe, c3d9187).
// No links out to Google Maps: the stage website took them away (c3d9187).

const SIDE = 16;
const GAP = 12;
// Google's star yellow, and the grey under it.
const STAR_YELLOW = '#FBBC04';
const STAR_EMPTY = 'rgba(35,31,26,0.15)';
const HAIRLINE = 'rgba(35,31,26,0.1)';
const GOOGLE_COLOURS = ['#4285F4', '#EA4335', '#FBBC05', '#34A853'];
const CARD_PADDING = 22;

// ---------- the pieces ----------

// Five stars in Google's yellow, the filled part as wide as the rating
// (4.6 fills 92%).
export function GoogleStars({
  rating,
  size = 16,
  style,
}: {
  rating: number;
  size?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const value = Math.max(0, Math.min(5, rating));
  const row = (color: string) => (
    <View style={[styles.starRow, { width: size * 5 }]}>
      {[0, 1, 2, 3, 4].map(i => (
        <Star key={i} size={size} color={color} fill={color} strokeWidth={0} />
      ))}
    </View>
  );
  return (
    <View
      style={[styles.stars, style]}
      accessible
      accessibilityRole="image"
      accessibilityLabel={`Rated ${
        Number.isInteger(value) ? value : value.toFixed(1)
      } out of 5`}
    >
      {row(STAR_EMPTY)}
      <View style={[styles.starFill, { width: `${(value / 5) * 100}%` }]}>
        {row(STAR_YELLOW)}
      </View>
    </View>
  );
}

// "Google" in its own colours. Put it inside a Text: it takes that size.
const GOOGLE_LETTERS: [string, string][] = [
  ['G', '#4285F4'],
  ['o', '#EA4335'],
  ['o', '#FBBC05'],
  ['g', '#4285F4'],
  ['l', '#34A853'],
  ['e', '#EA4335'],
];

export function GoogleWordmark({ style }: { style?: StyleProp<TextStyle> }) {
  return (
    <Text style={[styles.wordmark, style]}>
      {GOOGLE_LETTERS.map(([letter, color], i) => (
        <Text key={i} style={{ color }}>
          {letter}
        </Text>
      ))}
    </Text>
  );
}

// Google's four colours as a thin bar along the top of a badge.
function GoogleBar({ height }: { height: number }) {
  return (
    <View style={[styles.bar, { height }]}>
      {GOOGLE_COLOURS.map(c => (
        <View key={c} style={[styles.barPart, { backgroundColor: c }]} />
      ))}
    </View>
  );
}

// ---------- Home: the strip under the banner ----------

// "Rated 4.9 on Google ★★★★★ 20 reviews"; a tap scrolls down to the
// reviews. (The website's "Read reviews" words are hidden, 9bd22fe.)
export function GoogleRatingStrip({ onPress }: { onPress?: () => void }) {
  const g = useGoogleReviews();
  if (!g) return null;
  return (
    <Touch
      style={styles.strip}
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityLabel={`Rated ${g.rating.toFixed(
        1,
      )} out of 5 on Google, ${reviewCount(g.total)}. Show the reviews`}
    >
      <View style={styles.stripPart}>
        <GoogleIcon size={20} />
        <Sans>
          Rated <Text style={styles.strong}>{g.rating.toFixed(1)}</Text> on{' '}
          <GoogleWordmark />
        </Sans>
      </View>
      <View style={styles.stripPart}>
        <GoogleStars rating={g.rating} size={16} />
        <Sans style={styles.muted}>{reviewCount(g.total)}</Sans>
      </View>
    </Touch>
  );
}

// ---------- Product page: the shop's rating ----------

// "AllBoutiqs is rated 4.9 on Google", the stars and the number of reviews.
// It is the shop's rating, not the piece's - said in words so no one takes
// it for the product's own. A tap scrolls down to the Google reviews on the
// page (website 9bd22fe). Hidden until there are Google reviews.
export function GoogleRatingBadge({
  onPress,
  style,
}: {
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const g = useGoogleRating();
  if (!g) return null;
  const word = ratingWord(g.rating);
  return (
    <Touch
      style={[styles.productBadge, style]}
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityLabel={`AllBoutiqs is rated ${g.rating.toFixed(
        1,
      )} out of 5 on Google, ${reviewCount(g.total)}. Show the Google reviews`}
    >
      <GoogleBar height={4} />
      <View style={styles.productBadgeBody}>
        <View style={[styles.gCircle, styles.gCircleSmall]}>
          <GoogleIcon size={24} />
        </View>
        <View style={styles.flex1}>
          <Sans style={styles.productBadgeText}>
            <Text style={styles.strong}>AllBoutiqs</Text> is rated{' '}
            <Text style={styles.strong}>{g.rating.toFixed(1)}</Text> on{' '}
            <GoogleWordmark />
          </Sans>
          <View style={styles.productBadgeRow}>
            <GoogleStars rating={g.rating} size={14} />
            <Sans style={styles.small}>
              {reviewCount(g.total)}
              {word ? ` · ${word}` : ''}
            </Sans>
          </View>
        </View>
        {onPress ? (
          <ChevronRight size={16} color={colors.mutedForeground} />
        ) : null}
      </View>
    </Touch>
  );
}

// ---------- "Loved by our customers" ----------

type Viewing =
  | { kind: 'photos'; images: string[]; start: number }
  | { kind: 'video'; uri: string };

// The overall rating in a "Google Reviews" badge, then the newest reviews
// (up to 12, every rating) to swipe through: who wrote it, when, the stars,
// what they wrote and the photos or videos they added (a tap opens them).
export function GoogleReviews() {
  const g = useGoogleReviews();
  const { width } = useWindowDimensions();
  const [viewing, setViewing] = useState<Viewing | null>(null);
  if (!g) return null;
  // About one card and a bit of the next, as the website on a phone (86%).
  const cardWidth = Math.round(Math.min((width - SIDE * 2) * 0.86, 360));

  const open = (review: GoogleReview, index: number) => {
    const picked = review.photos[index];
    if (!picked) return;
    if (picked.video) {
      setViewing({ kind: 'video', uri: picked.video });
      return;
    }
    // The photos only (a video opens on its own), starting at the one tapped.
    const photos = review.photos.filter(p => !p.video);
    setViewing({
      kind: 'photos',
      images: photos.map(p => googlePhotoUrl(p.thumb, 1600)),
      start: Math.max(0, photos.indexOf(picked)),
    });
  };

  return (
    <View style={styles.section}>
      <SectionHeader
        eyebrowText="Real reviews from Google"
        title="Loved by"
        accent="our customers"
      />
      <GoogleBadge g={g} />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.rail}
        snapToInterval={cardWidth + GAP}
        decelerationRate="fast"
        style={styles.railBox}
      >
        {g.reviews.map(r => (
          <ReviewCard
            key={r.id}
            review={r}
            width={cardWidth}
            onOpen={i => open(r, i)}
          />
        ))}
      </ScrollView>
      {viewing?.kind === 'photos' ? (
        <PhotoViewer
          images={viewing.images}
          start={viewing.start}
          visible
          onClose={() => setViewing(null)}
        />
      ) : null}
      {viewing?.kind === 'video' ? (
        <VideoViewer
          uri={viewing.uri}
          visible
          onClose={() => setViewing(null)}
        />
      ) : null}
    </View>
  );
}

// The "Google Reviews" badge: Google's colours on top, the G, the overall
// rating, its stars and the number of reviews. Not a link (website 9bd22fe).
function GoogleBadge({ g }: { g: GoogleReviewsData }) {
  const word = ratingWord(g.rating);
  return (
    <View
      style={styles.badge}
      accessible
      accessibilityLabel={`Google Reviews. Rated ${g.rating.toFixed(
        1,
      )} out of 5${word ? `, ${word}` : ''}, based on ${reviewCount(g.total)}`}
    >
      <GoogleBar height={6} />
      <View style={styles.badgeBody}>
        <View style={styles.badgeHead}>
          <View style={styles.gCircle}>
            <GoogleIcon size={28} />
          </View>
          <View style={styles.flex1}>
            <Text style={styles.badgeTitle}>
              <GoogleWordmark /> <Text style={styles.reviewsWord}>Reviews</Text>
            </Text>
            <Sans style={styles.small}>From our customers on Google</Sans>
          </View>
        </View>
        <View style={styles.badgeScore}>
          <Serif style={styles.badgeRating}>{g.rating.toFixed(1)}</Serif>
          <View style={styles.flex1}>
            {word ? <Text style={styles.badgeWord}>{word}</Text> : null}
            <GoogleStars rating={g.rating} size={20} style={styles.mt4} />
            <Sans style={[styles.muted, styles.mt4]}>
              Based on {reviewCount(g.total)}
            </Sans>
          </View>
        </View>
      </View>
    </View>
  );
}

function ReviewCard({
  review,
  width,
  onOpen,
}: {
  review: GoogleReview;
  width: number;
  onOpen: (index: number) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const long = review.text.length > 220 || review.text.split('\n').length > 5;
  const shown = review.photos.slice(0, 4);
  const more = review.photos.length - shown.length;
  // Four equal squares across the card, never wider than it (website
  // 8fc785a): the card less its padding and border, at most 288 px.
  const grid = Math.min(width - CARD_PADDING * 2 - 2, 288);
  const thumb = Math.floor((grid - 3 * 8) / 4);

  return (
    <View style={[styles.card, { width }]}>
      <View style={styles.cardHead}>
        <Avatar name={review.name} photo={review.photo} />
        <View style={styles.flex1}>
          <Text style={styles.name} numberOfLines={1}>
            {review.name}
          </Text>
          <Sans style={styles.small}>{timeAgo(review.at)}</Sans>
        </View>
        <GoogleIcon size={20} />
      </View>
      <GoogleStars rating={review.rating} size={16} style={styles.cardStars} />
      {review.text ? (
        <>
          <Sans
            style={styles.reviewText}
            numberOfLines={expanded ? undefined : 5}
          >
            {review.text}
          </Sans>
          {long ? (
            <Touch
              hitSlop={8}
              onPress={() => setExpanded(e => !e)}
              style={styles.readMore}
            >
              <Text style={styles.readMoreText}>
                {expanded ? 'Show less' : 'Read more'}
              </Text>
            </Touch>
          ) : null}
        </>
      ) : null}
      <View style={styles.cardFoot}>
        {shown.length > 0 ? (
          <View style={styles.thumbs}>
            {shown.map((p, i) => (
              <Touch
                key={`${i}-${p.thumb}`}
                onPress={() => onOpen(i)}
                style={[styles.thumb, { width: thumb, height: thumb }]}
                accessibilityRole="button"
                accessibilityLabel={`Open ${p.video ? 'video' : 'photo'} ${
                  i + 1
                } of ${review.photos.length} from ${review.name}`}
              >
                <GooglePhoto
                  src={p.thumb}
                  size={160}
                  style={StyleSheet.absoluteFill}
                />
                {p.video ? (
                  <View style={[styles.cover, styles.videoCover]}>
                    <Play size={20} color={colors.ivory} fill={colors.ivory} />
                  </View>
                ) : null}
                {i === shown.length - 1 && more > 0 ? (
                  <View style={[styles.cover, styles.moreCover]}>
                    <Text style={styles.moreText}>+{more}</Text>
                  </View>
                ) : null}
              </Touch>
            ))}
          </View>
        ) : null}
        <View style={styles.posted}>
          <GoogleIcon size={14} />
          <Sans style={styles.small}>
            Posted on <GoogleWordmark />
          </Sans>
        </View>
      </View>
    </View>
  );
}

// The reviewer's Google photo, else their initial on maroon.
function Avatar({ name, photo }: { name: string; photo: string | null }) {
  const [broken, setBroken] = useState(false);
  if (photo && !broken) {
    return (
      <Image
        source={{ uri: photo }}
        style={styles.avatar}
        onError={() => setBroken(true)}
      />
    );
  }
  return (
    <View style={[styles.avatar, styles.avatarEmpty]}>
      <Serif style={styles.avatarLetter}>
        {(Array.from(name.trim())[0] ?? 'G').toUpperCase()}
      </Serif>
    </View>
  );
}

// A Google photo at the size asked for, or the link as Google gave it if
// that size can't be had.
function GooglePhoto({
  src,
  size,
  style,
}: {
  src: string;
  size: number;
  style?: StyleProp<ImageStyle>;
}) {
  const [plain, setPlain] = useState(false);
  return (
    <Image
      source={{ uri: plain ? src : googlePhotoUrl(src, size) }}
      style={style}
      resizeMode="cover"
      onError={() => setPlain(true)}
    />
  );
}

const styles = StyleSheet.create({
  flex1: { flex: 1, minWidth: 0 },
  mt4: { marginTop: 4 },
  strong: { fontFamily: fonts.sansSemi },
  muted: { color: colors.mutedForeground },
  small: { fontSize: 12, color: colors.mutedForeground },
  wordmark: { fontFamily: fonts.sansMedium, letterSpacing: -0.2 },
  stars: { alignSelf: 'flex-start' },
  starRow: { flexDirection: 'row' },
  starFill: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    overflow: 'hidden',
  },
  bar: { flexDirection: 'row' },
  barPart: { flex: 1 },

  strip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    columnGap: 12,
    rowGap: 6,
    paddingHorizontal: SIDE,
    paddingVertical: 12,
    backgroundColor: colors.ivory,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  stripPart: { flexDirection: 'row', alignItems: 'center', gap: 8 },

  productBadge: {
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  productBadgeBody: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  productBadgeText: { fontSize: 14, lineHeight: 20 },
  productBadgeRow: {
    marginTop: 4,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 8,
    rowGap: 2,
  },
  gCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  gCircleSmall: { width: 40, height: 40, borderRadius: 20 },

  section: { paddingVertical: 36 },
  badge: {
    marginHorizontal: SIDE,
    marginTop: 10,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: HAIRLINE,
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 10 },
    elevation: 3,
  },
  badgeBody: { padding: 22 },
  badgeHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  badgeTitle: {
    fontFamily: fonts.sans,
    fontSize: 20,
    lineHeight: 26,
    color: colors.foreground,
  },
  badgeScore: {
    marginTop: 20,
    paddingTop: 20,
    borderTopWidth: 1,
    borderTopColor: HAIRLINE,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  reviewsWord: { color: 'rgba(35,31,26,0.7)' },
  badgeRating: { fontSize: 48, lineHeight: 56 },
  badgeWord: {
    fontFamily: fonts.sansSemi,
    fontSize: 12,
    letterSpacing: 2.2,
    textTransform: 'uppercase',
    color: colors.foreground,
  },

  railBox: { marginTop: 28 },
  rail: { gap: GAP, paddingHorizontal: SIDE },
  card: {
    padding: CARD_PADDING,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: HAIRLINE,
  },
  cardStars: { marginTop: 16 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: {
    fontFamily: fonts.sansMedium,
    fontSize: 15,
    color: colors.foreground,
  },
  reviewText: {
    marginTop: 12,
    fontSize: 15,
    lineHeight: 24,
    color: 'rgba(35,31,26,0.8)',
  },
  readMore: { marginTop: 8, alignSelf: 'flex-start' },
  readMoreText: {
    fontFamily: fonts.sansMedium,
    fontSize: 11,
    letterSpacing: 2,
    textTransform: 'uppercase',
    color: colors.primary,
  },
  // Pinned to the bottom, so every card's "Posted on Google" lines up.
  cardFoot: { marginTop: 'auto', paddingTop: 20 },
  thumbs: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  thumb: { overflow: 'hidden', backgroundColor: colors.muted },
  cover: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoCover: { backgroundColor: 'rgba(27,22,19,0.3)' },
  moreCover: { backgroundColor: 'rgba(27,22,19,0.6)' },
  moreText: { fontFamily: fonts.sansMedium, fontSize: 14, color: colors.ivory },
  posted: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: HAIRLINE,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.muted,
  },
  avatarEmpty: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.maroonDeep,
  },
  avatarLetter: { fontSize: 18, color: colors.ivory },
});
