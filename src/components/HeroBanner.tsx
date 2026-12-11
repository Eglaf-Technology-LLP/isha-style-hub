import { useIsFocused } from '@react-navigation/native';
import { useEffect, useRef, useState } from 'react';
import {
  FlatList,
  ImageSourcePropType,
  Linking,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import Video from 'react-native-video';
import { CONFIG } from '@/config';
import {
  BUNDLED_HERO_IMAGES,
  HERO_SLIDES,
  HeroSlide,
} from '@/content/storefront';
import { useHeroSlides } from '@/lib/catalog';
import { useGo } from '@/navigation';
import { colors, fonts } from '@/theme';
import { Eyebrow, JaalPattern, Touch } from './ui';

// Home page banner (the website's HeroCarousel): slides from Admin > Home
// Banner that move on by themselves (not while touched), with a story-style
// progress bar; the built-in slides only if those can't be loaded, and no
// banner at all when every slide is switched off. The slide on screen moves
// like the website's: its photo slowly zooms out (Ken Burns), its text rises
// in, and a video slide plays (muted, looping). With "Reduce motion" on in
// the phone's settings, photos and text stay still.
export function HeroBanner() {
  const { width, height: screen } = useWindowDimensions();
  const { data, isLoading, isError } = useHeroSlides();
  // Portrait, close to the phone photo admins upload (about 1080 x 1600).
  const height = Math.round(Math.min(width * 1.4, screen * 0.7));
  if (isLoading)
    return <View style={{ height, backgroundColor: colors.maroonDeep }} />;
  const slides = isError ? HERO_SLIDES : data ?? [];
  if (slides.length === 0) return null;
  return <Carousel slides={slides} width={width} height={height} />;
}

// The website's SLIDE_MS: how long each slide stays.
const SLIDE_MS = 6500;

function Carousel({
  slides,
  width,
  height,
}: {
  slides: HeroSlide[];
  width: number;
  height: number;
}) {
  const [index, setIndex] = useState(0);
  // While a finger is on it, or Home isn't the open page: it doesn't move
  // on, and a video doesn't play behind another page.
  const [held, setHeld] = useState(false);
  const focused = useIsFocused();
  const listRef = useRef<FlatList<HeroSlide>>(null);
  const count = slides.length;
  const running = count > 1 && !held && focused;
  // The active segment of the progress bar, 0 to 1 over SLIDE_MS.
  const progress = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(progress);
    progress.value = 0;
    if (!running) return;
    progress.value = withTiming(1, {
      duration: SLIDE_MS,
      easing: Easing.linear,
    });
    const t = setTimeout(() => {
      const next = (index + 1) % count;
      listRef.current?.scrollToOffset({
        offset: next * width,
        animated: true,
      });
      setIndex(next);
    }, SLIDE_MS);
    return () => clearTimeout(t);
  }, [index, running, count, width, progress]);

  const fill = useAnimatedStyle(() => ({
    width: `${progress.value * 100}%`,
  }));

  return (
    <View>
      <FlatList
        ref={listRef}
        data={slides}
        keyExtractor={s => s.id}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        extraData={`${index}-${focused}`}
        onScrollBeginDrag={() => setHeld(true)}
        // A drag that ends without any momentum (back on the same slide)
        // sends no momentum end: let go here too.
        onScrollEndDrag={() => setHeld(false)}
        onMomentumScrollEnd={e => {
          setHeld(false);
          setIndex(Math.round(e.nativeEvent.contentOffset.x / width));
        }}
        renderItem={({ item, index: i }) => (
          <Slide
            slide={item}
            width={width}
            height={height}
            active={i === index}
            playing={i === index && focused}
          />
        )}
      />
      {count > 1 ? (
        <View style={styles.bars} pointerEvents="none">
          {slides.map((s, i) => (
            <View key={s.id} style={styles.bar}>
              {i < index ? <View style={styles.barFull} /> : null}
              {i === index ? (
                <Animated.View style={[styles.barFill, fill]} />
              ) : null}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const isExternal = (href: string) => /^https?:\/\//i.test(href);

// The phone photo when there is one. Website paths ("/hero/...") are the
// website's own files.
function photo(slide: HeroSlide): ImageSourcePropType | null {
  const src = slide.mobileImage || slide.image;
  if (!src) return null;
  if (typeof src === 'number') return src;
  if (BUNDLED_HERO_IMAGES[src]) return BUNDLED_HERO_IMAGES[src];
  return { uri: src.startsWith('/') ? `${CONFIG.siteUrl}${src}` : src };
}

const videoUri = (src: string) =>
  src.startsWith('/') ? `${CONFIG.siteUrl}${src}` : src;

// The website's animations: ken-burns (scale 1.08 -> 1 over 9 s, ease-out)
// and fade-up (opacity 0 -> 1, 18 px up, 0.7 s).
const KEN_BURNS_MS = 9000;
const FADE_UP_MS = 700;
const FADE_UP_EASING = Easing.bezier(0.22, 1, 0.36, 1);

function useSlideMotion(active: boolean) {
  const reduceMotion = useReducedMotion();
  const zoom = useSharedValue(1);
  const rise = useSharedValue(1);
  useEffect(() => {
    if (!active || reduceMotion) {
      zoom.value = 1;
      rise.value = 1;
      return;
    }
    zoom.value = 1.08;
    zoom.value = withTiming(1, {
      duration: KEN_BURNS_MS,
      easing: Easing.out(Easing.quad),
    });
    rise.value = 0;
    rise.value = withTiming(1, {
      duration: FADE_UP_MS,
      easing: FADE_UP_EASING,
    });
  }, [active, reduceMotion, zoom, rise]);
  const photoStyle = useAnimatedStyle(() => ({
    transform: [{ scale: zoom.value }],
  }));
  const textStyle = useAnimatedStyle(() => ({
    opacity: rise.value,
    transform: [{ translateY: (1 - rise.value) * 18 }],
  }));
  return { photoStyle, textStyle };
}

function Slide({
  slide,
  width,
  height,
  active,
  playing,
}: {
  slide: HeroSlide;
  width: number;
  height: number;
  active: boolean;
  playing: boolean;
}) {
  const go = useGo();
  const { photoStyle, textStyle } = useSlideMotion(active);
  const [videoFailed, setVideoFailed] = useState(false);
  // Shop pages open in the app; anything else on the website or in the browser.
  const open = (href: string) => {
    if (isExternal(href)) return Linking.openURL(href);
    if (!go(href)) Linking.openURL(`${CONFIG.siteUrl}${href}`);
  };

  const image = photo(slide);
  const video = slide.video && !videoFailed ? videoUri(slide.video) : null;
  const hasMedia = !!image || !!video;
  const centered = slide.align === 'center' || !hasMedia;
  const overlay = slide.overlay !== false;
  const buttonLabel = slide.cta?.label?.trim();
  // A link with no button text: the whole slide is tappable.
  const wholeSlideHref = slide.cta && !buttonLabel ? slide.cta.href : undefined;
  const hasText = !!(
    slide.eyebrow ||
    slide.title ||
    slide.titleAccent ||
    slide.subtitle ||
    buttonLabel ||
    slide.secondaryCta
  );
  const textAlign = centered ? 'center' : 'left';

  const body = (
    <>
      {hasMedia ? (
        <>
          {image ? (
            <Animated.Image
              source={image}
              style={[StyleSheet.absoluteFill, photoStyle]}
              resizeMode="cover"
            />
          ) : null}
          {/* Only the slide on screen plays (and only while Home is open);
              the photo underneath shows until its first frame. */}
          {video && playing ? (
            <Video
              source={{ uri: video }}
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
              muted
              repeat
              disableFocus
              playInBackground={false}
              shutterColor="transparent"
              onError={() => setVideoFailed(true)}
            />
          ) : null}
          {overlay ? (
            centered ? (
              <View style={[StyleSheet.absoluteFill, styles.shade]} />
            ) : (
              <Svg style={StyleSheet.absoluteFill}>
                <Defs>
                  <LinearGradient
                    id={`shade-${slide.id}`}
                    x1="0"
                    y1="0"
                    x2="1"
                    y2="0"
                  >
                    <Stop
                      offset="0"
                      stopColor={colors.ink}
                      stopOpacity={0.75}
                    />
                    <Stop
                      offset="0.5"
                      stopColor={colors.ink}
                      stopOpacity={0.35}
                    />
                    <Stop offset="1" stopColor={colors.ink} stopOpacity={0} />
                  </LinearGradient>
                </Defs>
                <Rect
                  width="100%"
                  height="100%"
                  fill={`url(#shade-${slide.id})`}
                />
              </Svg>
            )
          ) : null}
        </>
      ) : (
        // No photo: the website's maroon design, its gold jaal fading out
        // towards the edges.
        <>
          <JaalPattern fade />
          <View style={styles.frame} />
        </>
      )}

      {hasText ? (
        <Animated.View
          pointerEvents="box-none"
          style={[styles.text, centered && styles.textCentered, textStyle]}
        >
          {slide.eyebrow ? (
            <Eyebrow style={[styles.eyebrow, { textAlign }]}>
              {slide.eyebrow}
            </Eyebrow>
          ) : null}
          {slide.title || slide.titleAccent ? (
            <Text style={[styles.title, { textAlign }]}>
              {slide.title}
              {slide.titleAccent ? (
                <>
                  {slide.title ? '\n' : null}
                  <Text style={styles.accent}>{slide.titleAccent}</Text>
                </>
              ) : null}
            </Text>
          ) : null}
          {!hasMedia ? <View style={styles.ornament} /> : null}
          {slide.subtitle ? (
            <Text
              style={[styles.subtitle, { textAlign }, hasMedia && styles.gap]}
            >
              {slide.subtitle}
            </Text>
          ) : null}
          {buttonLabel || slide.secondaryCta ? (
            <View style={[styles.buttons, centered && styles.buttonsCentered]}>
              {buttonLabel && slide.cta ? (
                <Touch
                  style={styles.cta}
                  onPress={() => open(slide.cta!.href)}
                  accessibilityRole="link"
                >
                  <Text style={styles.ctaText}>{buttonLabel}</Text>
                </Touch>
              ) : null}
              {slide.secondaryCta ? (
                <Touch
                  style={styles.secondary}
                  onPress={() => open(slide.secondaryCta!.href)}
                  accessibilityRole="link"
                >
                  <Text style={[styles.ctaText, styles.secondaryText]}>
                    {slide.secondaryCta.label}
                  </Text>
                </Touch>
              ) : null}
            </View>
          ) : null}
        </Animated.View>
      ) : null}
    </>
  );

  const box = [styles.slide, { width, height }];
  return wholeSlideHref ? (
    <Touch
      style={box}
      onPress={() => open(wholeSlideHref)}
      accessibilityRole="link"
      accessibilityLabel={slide.title || 'Open offer'}
    >
      {body}
    </Touch>
  ) : (
    <View style={box}>{body}</View>
  );
}

const styles = StyleSheet.create({
  slide: { overflow: 'hidden', backgroundColor: colors.maroonDeep },
  shade: { backgroundColor: 'rgba(27,22,19,0.45)' },
  frame: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    margin: 14,
    borderWidth: 1,
    borderColor: colors.goldSoft,
  },
  text: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingBottom: 24,
  },
  textCentered: { alignItems: 'center' },
  eyebrow: { marginBottom: 14 },
  title: {
    fontFamily: fonts.serif,
    fontSize: 34,
    lineHeight: 40,
    color: colors.ivory,
  },
  accent: { fontFamily: fonts.serifItalic, color: 'rgba(252,251,248,0.95)' },
  ornament: {
    width: 56,
    height: 1,
    backgroundColor: colors.gold,
    marginVertical: 20,
    alignSelf: 'center',
  },
  subtitle: {
    fontFamily: fonts.sans,
    fontSize: 15,
    lineHeight: 23,
    color: 'rgba(252,251,248,0.8)',
    maxWidth: 420,
  },
  gap: { marginTop: 16 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 24 },
  buttonsCentered: { justifyContent: 'center' },
  cta: {
    height: 46,
    paddingHorizontal: 22,
    justifyContent: 'center',
    backgroundColor: colors.ivory,
  },
  ctaText: {
    fontFamily: fonts.sansMedium,
    fontSize: 11,
    letterSpacing: 2.2,
    textTransform: 'uppercase',
    color: colors.ink,
  },
  secondary: {
    height: 46,
    paddingHorizontal: 22,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(252,251,248,0.6)',
  },
  secondaryText: { color: colors.ivory },
  // Story-style progress: one segment per slide, the current one filling.
  bars: {
    position: 'absolute',
    bottom: 16,
    left: 20,
    right: 20,
    flexDirection: 'row',
    gap: 6,
  },
  bar: {
    flex: 1,
    height: 3,
    overflow: 'hidden',
    backgroundColor: 'rgba(252,251,248,0.3)',
  },
  barFull: { ...StyleSheet.absoluteFill, backgroundColor: colors.ivory },
  barFill: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.ivory,
  },
});
