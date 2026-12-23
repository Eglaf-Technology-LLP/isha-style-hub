import { Image } from 'react-native';
import { useGo } from '@/navigation';
import { Heart, Play, Star } from 'lucide-react-native';
import { memo, useRef, useState } from 'react';
import { type HostInstance, StyleSheet, Text, View } from 'react-native';
import Video from 'react-native-video';
import {
  canBeOrdered,
  displayPrice,
  isNewArrival,
  Product,
  useRatings,
} from '@/lib/catalog';
import { useOnScreen, useVideoTurn } from '@/lib/cardVideo';
import { discountPercent, formatINR } from '@/lib/format';
import { shopperVideo } from '@/lib/productMedia';
import { useWishlist } from '@/lib/stores';
import { colors, fonts } from '@/theme';
import { Placeholder, Touch } from './ui';

// The product tile: 3:4 photo, NEW / SOLD OUT tag, wishlist heart, boutique
// in small capitals, name, price with MRP struck through and % off. The
// whole photo shows, never cropped: one that isn't 3:4 sits on the cream
// background (as on the website).
export const ProductCard = memo(function ProductCard({
  product,
  width,
}: {
  product: Product;
  width: number;
}) {
  const go = useGo();
  const wished = useWishlist(st => st.ids.includes(product.id));
  const toggle = useWishlist(st => st.toggle);
  // The price of the variant the product page opens with.
  const price = displayPrice(product);
  const off = discountPercent(price, product.compare_at_price);
  // Made to order counts as available (a Made to Order listing, or sold-out
  // sizes the boutique makes to order): no "Out of Stock" on the card.
  // "Out of Stock" as on the website (client corrections Part 8, 2).
  const soldOut = !canBeOrdered(product);
  const rating = useRatings().data?.get(product.id);
  // A piece with an approved video (website ProductCard): one the boutique
  // put first ("Show video first") plays on the card itself; any other
  // says "Video" on the photo.
  const video = shopperVideo(product);
  const leadVideo = video?.position === 0 ? video.url : null;
  const hasVideo = !!video && !leadVideo;

  return (
    <Touch
      style={{ width }}
      onPress={() => go(`/product/${product.id}`)}
      accessibilityLabel={`${product.name}, ${formatINR(price)}`}
    >
      <View style={[styles.photo, { width, height: (width * 4) / 3 }]}>
        {product.images[0] ? (
          <Image
            source={{ uri: product.images[0] }}
            style={StyleSheet.absoluteFill}
            resizeMode="contain"
          />
        ) : (
          <Placeholder label={product.name.charAt(0)} />
        )}
        {leadVideo ? <CardVideo uri={leadVideo} /> : null}
        {soldOut ? (
          <Text style={[styles.tag, { color: colors.mutedForeground }]}>
            Out of Stock
          </Text>
        ) : isNewArrival(product) ? (
          <Text style={styles.tag}>New</Text>
        ) : null}
        {rating || hasVideo ? (
          <View style={styles.bottomTags}>
            {hasVideo ? (
              <View style={styles.chip}>
                <Play
                  size={9}
                  color={colors.foreground}
                  fill={colors.foreground}
                />
                <Text style={styles.videoText}>Video</Text>
              </View>
            ) : null}
            {rating ? (
              <View style={styles.chip}>
                <Text style={styles.ratingText}>{rating.avg.toFixed(1)}</Text>
                <Star size={10} color={colors.gold} fill={colors.gold} />
                <Text style={styles.ratingCount}>| {rating.count}</Text>
              </View>
            ) : null}
          </View>
        ) : null}
        <Touch
          haptic
          hitSlop={8}
          onPress={() => toggle(product.id)}
          style={styles.heart}
          accessibilityLabel={
            wished ? 'Remove from wishlist' : 'Add to wishlist'
          }
        >
          <Heart
            size={17}
            color={wished ? colors.primary : colors.foreground}
            fill={wished ? colors.primary : 'transparent'}
            strokeWidth={1.7}
          />
        </Touch>
      </View>
      <View style={styles.info}>
        {product.vendor?.name ? (
          <Text style={styles.brand} numberOfLines={1}>
            {product.vendor.name}
          </Text>
        ) : null}
        <Text style={styles.name} numberOfLines={1}>
          {product.name}
        </Text>
        <View style={styles.priceRow}>
          <Text style={styles.price}>{formatINR(price)}</Text>
          {off ? (
            <>
              <Text style={styles.mrp}>
                {formatINR(product.compare_at_price)}
              </Text>
              <Text style={styles.off}>{off}% off</Text>
            </>
          ) : null}
        </View>
      </View>
    </Touch>
  );
});

// The lead video over the card's photo (website CardVideo): muted, looping,
// filling the frame, while at least 40% of the card is on screen. Mounted
// only while it plays, so a card off screen holds no player; the photo
// underneath shows until the first frame, and stays if the video fails.
function CardVideo({ uri }: { uri: string }) {
  const frame = useRef<HostInstance>(null);
  const onScreen = useOnScreen(frame, 0.4);
  const play = useVideoTurn(onScreen);
  const [failed, setFailed] = useState(false);
  return (
    <View
      ref={frame}
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      collapsable={false}
    >
      {play && !failed ? (
        <Video
          source={{ uri }}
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
    </View>
  );
}

const styles = StyleSheet.create({
  bottomTags: {
    position: 'absolute',
    left: 8,
    bottom: 8,
    flexDirection: 'row',
    gap: 4,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(252,251,248,0.92)',
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  videoText: {
    fontFamily: fonts.sansMedium,
    fontSize: 10,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: colors.foreground,
  },
  ratingText: {
    fontFamily: fonts.sansSemi,
    fontSize: 11,
    color: colors.foreground,
  },
  ratingCount: {
    fontFamily: fonts.sans,
    fontSize: 11,
    color: colors.mutedForeground,
  },
  photo: { backgroundColor: colors.ivory, overflow: 'hidden' },
  tag: {
    position: 'absolute',
    top: 8,
    left: 0,
    backgroundColor: colors.ivory,
    paddingHorizontal: 8,
    paddingVertical: 3,
    fontFamily: fonts.sansMedium,
    fontSize: 10,
    letterSpacing: 1.6,
    textTransform: 'uppercase',
    color: colors.primary,
  },
  heart: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(252,251,248,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  info: { paddingTop: 8, paddingHorizontal: 2, paddingBottom: 4 },
  brand: {
    fontFamily: fonts.sansSemi,
    fontSize: 12,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: colors.foreground,
  },
  name: {
    fontFamily: fonts.sans,
    fontSize: 13,
    color: colors.mutedForeground,
    marginTop: 2,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
    marginTop: 4,
    flexWrap: 'wrap',
  },
  price: { fontFamily: fonts.sansSemi, fontSize: 14, color: colors.foreground },
  mrp: {
    fontFamily: fonts.sans,
    fontSize: 12,
    color: colors.mutedForeground,
    textDecorationLine: 'line-through',
  },
  off: { fontFamily: fonts.sansMedium, fontSize: 12, color: colors.gold },
});
