import { useGo, useParams } from '@/navigation';
import { useQuery } from '@tanstack/react-query';
import { Image } from 'react-native';
import {
  BadgeCheck,
  RotateCcw,
  ShieldCheck,
  Star,
  Truck,
} from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';
import { AppHeader } from '@/components/AppHeader';
import { Listing } from '@/components/Listing';
import { Button, Eyebrow, Placeholder, Sans, Serif } from '@/components/ui';
import {
  boutiqueBanner,
  useBoutiques,
  useCategories,
  useStoreSummary,
} from '@/lib/catalog';
import { formatINR } from '@/lib/format';
import { emptyFilters } from '@/lib/listing';
import {
  returnWindowAdjective,
  useReturnWindowHours,
  useShippingCharged,
} from '@/lib/settings';
import { supabase } from '@/lib/supabase';
import { sizedPhoto } from '@/lib/photo';
import { colors, fonts } from '@/theme';

// The boutique's shipping rates - only read (and shown) while customers are
// charged shipping at all.
function useStoreShipping(vendorId: string | undefined, charged: boolean) {
  return useQuery({
    queryKey: ['store-shipping', vendorId],
    enabled: !!vendorId && charged,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data } = await supabase
        .from('vendors')
        .select('shipping_flat_rate, free_shipping_threshold')
        .eq('id', vendorId!)
        .maybeSingle();
      return data as {
        shipping_flat_rate: number | null;
        free_shipping_threshold: number | null;
      } | null;
    },
  });
}

// Trusted Partner and the boutique's star rating (website StorePage).
function useStoreStanding(vendorId: string | undefined) {
  return useQuery({
    queryKey: ['store-standing', vendorId],
    enabled: !!vendorId,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data } = await supabase
        .from('vendors')
        .select('is_trusted, rating')
        .eq('id', vendorId!)
        .maybeSingle();
      return data as {
        is_trusted: boolean | null;
        rating: number | null;
      } | null;
    },
  });
}

// A boutique's own shop: banner, logo, story, then its pieces. Only the round
// logo overlaps the banner; the code line, name and description sit below.
export default function StoreScreen() {
  const { slug } = useParams<'Store'>();
  const { data: boutiques = [], isSuccess: boutiquesLoaded } = useBoutiques();
  const summary = useStoreSummary();
  const b = boutiques.find(x => x.slug === slug);
  const { data: categories = [] } = useCategories();
  // One return window for every boutique, set by AllBoutiqs.
  const windowHours = useReturnWindowHours();
  const { data: shippingCharged = false } = useShippingCharged();
  const { data: shipping } = useStoreShipping(b?.id, shippingCharged);
  const { data: standing } = useStoreStanding(b?.id);
  // Only this boutique's pieces (the listing's scope); the categories it
  // sells in can be ticked in Filter.
  const live = b ? summary.data?.boutiques.get(b.id) : undefined;
  const ownCategories = categories.filter(c => live?.categories.includes(c.id));
  // A boutique with no live product isn't shown to shoppers (client, 24 Nov
  // 2026) - an old link or a shared one lands here.
  const noLivePieces = !!b && summary.isSuccess && !live?.pieces;
  const go = useGo();

  // The website's store promises. No "Free shipping on every order" line and
  // no boutique return note (client corrections, 15 Nov 2026): returns are set
  // per product with the Returnable switch.
  const promises = [
    ...(shippingCharged && shipping
      ? [
          {
            icon: Truck,
            text: `Shipping ${formatINR(shipping.shipping_flat_rate)}${
              shipping.free_shipping_threshold
                ? ` · free above ${formatINR(shipping.free_shipping_threshold)}`
                : ''
            }`,
          },
        ]
      : []),
    {
      icon: RotateCcw,
      text: `${returnWindowAdjective(
        windowHours,
      )} returns on returnable pieces`,
    },
    {
      icon: ShieldCheck,
      text: 'Quality-checked by AllBoutiqs before it ships',
    },
  ];

  if (noLivePieces) {
    return (
      <View style={{ flex: 1 }}>
        <AppHeader back title={b.name} />
        <View style={styles.closed}>
          <Eyebrow>Boutique</Eyebrow>
          <Serif style={styles.closedTitle}>Not open right now</Serif>
          <Sans style={styles.closedText}>
            This boutique has no pieces on sale at the moment.
          </Sans>
          <Button
            label="See all boutiques"
            variant="outline"
            onPress={() => go('/boutiques')}
            style={{ marginTop: 24 }}
          />
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <AppHeader back title={b?.name ?? ''} />
      <Listing
        key={b?.id ?? 'loading'}
        scope={{ categoryId: null, vendorId: b?.id ?? null }}
        ready={!!b}
        notFound={boutiquesLoaded && !b}
        initial={emptyFilters()}
        categories={ownCategories}
        header={
          b ? (
            <View>
              {/* The boutique's phone banner, if it has one, in a box of
                  its own 3:2 shape so a 1080 x 720 photo isn't cut;
                  otherwise the wide banner, as before (website 94474a3). */}
              <View
                style={[
                  styles.banner,
                  b.mobile_banner_url ? styles.bannerPhone : null,
                ]}
              >
                {boutiqueBanner(b) ? (
                  <Image
                    source={{ uri: sizedPhoto(boutiqueBanner(b)!, 1600) }}
                    style={StyleSheet.absoluteFill}
                    resizeMode="cover"
                  />
                ) : (
                  <Placeholder label={b.name} dark />
                )}
              </View>
              <View style={styles.intro}>
                <View style={styles.logo}>
                  {b.logo_url ? (
                    <Image
                      source={{ uri: sizedPhoto(b.logo_url, 720) }}
                      style={StyleSheet.absoluteFill}
                      resizeMode="cover"
                    />
                  ) : (
                    <Serif style={{ fontSize: 26, color: colors.primary }}>
                      {b.name.charAt(0)}
                    </Serif>
                  )}
                </View>
                {b.boutique_code ? (
                  <Eyebrow style={styles.code}>
                    Boutique · {b.boutique_code}
                  </Eyebrow>
                ) : null}
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    marginTop: b.boutique_code ? 4 : 10,
                  }}
                >
                  <Serif style={{ fontSize: 26, flexShrink: 1 }}>
                    {b.name}
                  </Serif>
                  {b.is_verified ? (
                    <BadgeCheck size={18} color={colors.gold} />
                  ) : null}
                </View>
                {b.is_founding || standing?.is_trusted || standing?.rating ? (
                  <View style={styles.badges}>
                    {b.is_founding ? (
                      <Text style={styles.badge}>Founding boutique</Text>
                    ) : null}
                    {standing?.is_trusted ? (
                      <View style={styles.badgeRow}>
                        <ShieldCheck size={11} color={colors.gold} />
                        <Text style={styles.badgeText}>Trusted Partner</Text>
                      </View>
                    ) : null}
                    {standing?.rating ? (
                      <View style={styles.ratingRow}>
                        <Star
                          size={13}
                          color={colors.gold}
                          fill={colors.gold}
                        />
                        <Text style={styles.ratingText}>{standing.rating}</Text>
                      </View>
                    ) : null}
                  </View>
                ) : null}
                {b.description ? (
                  <Sans
                    style={{
                      color: colors.mutedForeground,
                      textAlign: 'center',
                      marginTop: 8,
                      lineHeight: 21,
                    }}
                  >
                    {b.description}
                  </Sans>
                ) : null}
                <View style={styles.promises}>
                  {promises.map(({ icon: Icon, text }) => (
                    <View key={text} style={styles.promise}>
                      <Icon size={16} color={colors.gold} strokeWidth={1.7} />
                      <Text style={styles.promiseText}>{text}</Text>
                    </View>
                  ))}
                </View>
              </View>
            </View>
          ) : undefined
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  badges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
  },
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
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: colors.goldSoft,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  badgeText: {
    fontFamily: fonts.sansMedium,
    fontSize: 10,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: colors.foreground,
  },
  ratingRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  ratingText: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: colors.foreground,
  },
  closed: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  closedTitle: { fontSize: 28, marginTop: 10, textAlign: 'center' },
  closedText: {
    marginTop: 10,
    textAlign: 'center',
    color: colors.mutedForeground,
  },
  banner: { height: 150, overflow: 'hidden' },
  bannerPhone: { height: undefined, aspectRatio: 3 / 2 },
  intro: {
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingBottom: 6,
    marginTop: -36,
  },
  logo: {
    width: 72,
    height: 72,
    borderRadius: 36,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: colors.ivory,
    backgroundColor: colors.ivory,
    alignItems: 'center',
    justifyContent: 'center',
  },
  code: { marginTop: 12 },
  promises: { alignSelf: 'center', gap: 8, marginTop: 14 },
  promise: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  promiseText: {
    flexShrink: 1,
    fontFamily: fonts.sans,
    fontSize: 13,
    lineHeight: 19,
    color: colors.mutedForeground,
  },
});
