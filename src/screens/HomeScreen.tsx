import { ComponentRef, useRef, useState } from 'react';
import { Image, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { useGo } from '@/navigation';
import { ArrowRight } from 'lucide-react-native';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { AppHeader } from '@/components/AppHeader';
import { GoogleRatingStrip, GoogleReviews } from '@/components/GoogleReviews';
import { HeroBanner } from '@/components/HeroBanner';
import { budgetHref, BUDGETS } from '@/lib/listing';
import {
  BoutiqueBoards,
  FlashSales,
  OfferStrip,
} from '@/components/HomeExtras';
import {
  OccasionSplit,
  PromiseBand,
  RecentlyViewedRail,
  VideoReels,
} from '@/components/HomeSections';
import { ProductRail } from '@/components/ProductLists';
import {
  Eyebrow,
  JaalPattern,
  Placeholder,
  Sans,
  Serif,
  SectionHeader,
  Touch,
} from '@/components/ui';
import {
  categoryCover,
  Product,
  useCategories,
  useLiveBoutiques,
  useStoreHome,
  useStoreSummary,
  useVisitOrder,
} from '@/lib/catalog';
import { sizedPhoto } from '@/lib/photo';
import { colors, fonts } from '@/theme';

// At most this many boutique boards on Home; "All boutiques" has the rest.
// They come in a random order, so each visit shows a different 20 once there
// are more (website f4bbe51).
const HOME_BOUTIQUES = 20;
const NONE: Product[] = [];

export default function Home() {
  const go = useGo();
  // The rows (New arrivals, a random Handpicked mix, On sale) in one call,
  // and which categories / boutiques have pieces - not the whole catalogue
  // (website 21806a4).
  const home = useStoreHome();
  const summary = useStoreSummary();
  const { data: categories = [] } = useCategories();
  const liveBoutiques = useLiveBoutiques();
  const newest = home.data?.newest ?? [];
  // A random mix (no best-seller data yet): new pieces on every app start or
  // pull to refresh, the same pieces in a new order on each visit to Home.
  const handpicked = useVisitOrder(home.data?.handpicked ?? NONE);
  const sale = home.data?.sale ?? [];
  // The categories the admin picked for the home page (Admin > Categories),
  // as the website's "Shop by category" tiles - here only those with pieces.
  const homeCategories = categories.filter(
    c => c.show_on_home !== false && summary.data?.categories.has(c.id),
  );
  const refreshing = home.isRefetching || summary.isRefetching;
  const refresh = () => {
    home.refetch();
    summary.refetch();
  };

  // Whether "Watch & shop" is on screen, so its videos play only then. The
  // page's height and the section's place come from layout; the state only
  // changes when the section comes into or goes out of view.
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  // Where "Loved by our customers" starts, for the strip under the banner.
  const reviewsY = useRef(0);
  const viewport = useRef(0);
  const reelsBox = useRef({ y: 0, h: 0 });
  const scrollY = useRef(0);
  const [reelsInView, setReelsInView] = useState(false);
  const checkReels = () => {
    const { y, h } = reelsBox.current;
    const inView =
      h > 0 &&
      scrollY.current + viewport.current > y + h * 0.3 &&
      scrollY.current < y + h * 0.7;
    setReelsInView(v => (v === inView ? v : inView));
  };
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollY.current = e.nativeEvent.contentOffset.y;
    checkReels();
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <AppHeader />
      <ScrollView
        ref={scroller}
        showsVerticalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={200}
        onLayout={e => {
          viewport.current = e.nativeEvent.layout.height;
          checkReels();
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        <OfferStrip />

        {/* Category circles. No "Sale" circle: the website took its "New In"
            and "Sale" menu links away (44e7959); the sale rail stays. */}
        {homeCategories.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.circles}
            style={styles.circleBand}
          >
            {homeCategories.map(c => {
              // Its own image, else a random piece's photo, new on every
              // app start (website 5fb9092), else the newest piece's.
              const src =
                c.image_url ||
                home.data?.archCovers[c.id] ||
                categoryCover(c, summary.data);
              return (
                <Touch
                  key={c.id}
                  style={styles.circleItem}
                  onPress={() => go(`/category/${c.slug}`)}
                >
                  <View style={styles.circle}>
                    {src ? (
                      <Image
                        source={{ uri: sizedPhoto(src, 720) }}
                        style={StyleSheet.absoluteFill}
                        resizeMode="cover"
                      />
                    ) : (
                      <Placeholder label={c.name.charAt(0)} />
                    )}
                  </View>
                  <Text style={styles.circleLabel} numberOfLines={1}>
                    {c.name}
                  </Text>
                </Touch>
              );
            })}
          </ScrollView>
        ) : null}

        <HeroBanner />

        {/* "Rated 4.9 on Google" (website stage 0999d17): a tap scrolls down
            to the reviews. Hidden until there are Google reviews. */}
        <GoogleRatingStrip
          onPress={() =>
            scroller.current?.scrollTo({ y: reviewsY.current, animated: true })
          }
        />

        {/* The boutique boards are the first section under the banner
            (website, client corrections 15 Nov 2026, 2.1.3). */}
        <BoutiqueBoards
          live={liveBoutiques.data.slice(0, HOME_BOUTIQUES)}
          total={liveBoutiques.data.length}
        />

        <FlashSales />

        {/* No small promise strip here: the website has none (its promises
            are the "The AllBoutiqs promise" band further down). */}
        <ProductRail
          eyebrowText="Just landed"
          title="New"
          accent="arrivals"
          products={newest}
          loading={home.isLoading}
          action="View all"
          onAction={() => go('/category/all?sort=newest')}
        />

        {/* The website's home sections, in its order: For every occasion,
            Handpicked, Watch & shop, On sale, budgets, The AllBoutiqs
            promise, Recently viewed. (Not its "Sell on AllBoutiqs" band:
            left out on purpose.) */}
        <OccasionSplit />

        <ProductRail
          eyebrowText="Curated for you"
          title="Handpicked"
          accent="pieces"
          products={handpicked}
          loading={home.isLoading}
          action="Shop all"
          onAction={() => go('/category/all')}
        />

        <View
          onLayout={e => {
            const { y, height } = e.nativeEvent.layout;
            reelsBox.current = { y, h: height };
            checkReels();
          }}
        >
          <VideoReels inView={reelsInView} />
        </View>

        {sale.length >= 4 ? (
          <ProductRail
            eyebrowText="Limited time"
            title="On"
            accent="sale"
            products={sale}
            action="Shop the sale"
            onAction={() => go('/category/all?sale=1')}
          />
        ) : null}

        {/* Budget tiles (website 4028024, client 15 Dec 2026): the promise
            band's maroon with its jaal, a thin gold border and a second gold
            frame inside, gold label over a short gold line, cream price on
            one line and a "Shop now" button, so the whole box reads as
            something to tap. One per row, as the website on phones. */}
        <View style={{ paddingVertical: 10 }}>
          <SectionHeader
            eyebrowText="Shop by budget"
            title="Something for"
            accent="every budget"
          />
          <View style={styles.budgets}>
            {BUDGETS.map(b => (
              <Touch
                key={b.label}
                style={styles.budget}
                onPress={() => go(budgetHref(b))}
                accessibilityRole="button"
                accessibilityLabel={`${b.note}: ${b.label}. Shop now`}
              >
                <JaalPattern />
                <View style={styles.budgetFrame} pointerEvents="none" />
                <Eyebrow style={styles.budgetNote} numberOfLines={1}>
                  {b.note}
                </Eyebrow>
                <View style={styles.budgetRule} />
                <Serif
                  style={styles.budgetLabel}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {b.label}
                </Serif>
                <View style={styles.budgetButton}>
                  <Text style={styles.budgetButtonText}>Shop now</Text>
                  <ArrowRight
                    size={14}
                    color={colors.maroonDeep}
                    strokeWidth={1.8}
                  />
                </View>
              </Touch>
            ))}
          </View>
        </View>

        <View style={{ height: 20 }} />
        <PromiseBand />

        {/* Google reviews (website stage, 18-22 Dec 2026): hidden until the
            first sync from Google; sample ones in a stage build. */}
        <View onLayout={e => (reviewsY.current = e.nativeEvent.layout.y)}>
          <GoogleReviews />
        </View>

        <RecentlyViewedRail />

        {home.isError ? (
          <Sans style={styles.error}>
            Couldn't load the shop. Pull down to try again.
          </Sans>
        ) : null}
        <View style={{ height: 24 }} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  circleBand: {
    backgroundColor: colors.ivory,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  circles: { gap: 14, paddingHorizontal: 16, paddingVertical: 14 },
  circleItem: { width: 66, alignItems: 'center' },
  circle: {
    width: 62,
    height: 62,
    borderRadius: 31,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.goldSoft,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.ivory,
  },
  circleLabel: {
    fontFamily: fonts.sans,
    fontSize: 11,
    marginTop: 6,
    color: colors.foreground,
    maxWidth: 70,
  },
  // The website's four budget buckets, one per row as on its phone view.
  budgets: { gap: 14, paddingHorizontal: 16 },
  budget: {
    paddingHorizontal: 24,
    paddingVertical: 28,
    alignItems: 'flex-start',
    backgroundColor: colors.maroonDeep,
    borderWidth: 1,
    borderColor: 'rgba(181,138,74,0.7)', // gold/70
    overflow: 'hidden',
    shadowColor: colors.maroonDeep,
    shadowOpacity: 0.35,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 10 },
    elevation: 4,
  },
  // The second, inner gold frame.
  budgetFrame: {
    position: 'absolute',
    top: 6,
    left: 6,
    right: 6,
    bottom: 6,
    borderWidth: 1,
    borderColor: 'rgba(181,138,74,0.5)', // gold/50
  },
  budgetNote: { color: colors.gold, fontSize: 11, letterSpacing: 2.6 },
  budgetRule: {
    width: 40,
    height: 1,
    marginTop: 12,
    backgroundColor: 'rgba(181,138,74,0.8)',
  },
  budgetLabel: {
    alignSelf: 'stretch',
    color: colors.ivory,
    fontSize: 28,
    lineHeight: 36,
    marginTop: 14,
  },
  budgetButton: {
    marginTop: 24,
    height: 40,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.goldLight,
  },
  budgetButtonText: {
    fontFamily: fonts.sansMedium,
    fontSize: 11,
    letterSpacing: 2.4,
    textTransform: 'uppercase',
    color: colors.maroonDeep,
  },
  error: { textAlign: 'center', color: colors.destructive, padding: 16 },
});
