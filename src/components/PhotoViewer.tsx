import { X } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import {
  FlatList,
  Image,
  Modal,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import {
  GestureDetector,
  GestureHandlerRootView,
  useCompetingGestures,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
  useTapGesture,
} from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDecay,
  withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Video from 'react-native-video';
import { scheduleOnRN } from 'react-native-worklets';
import { mediaItems, type VideoSlot } from '@/lib/productMedia';
import { sizedPhoto } from '@/lib/photo';
import { colors, fonts } from '@/theme';
import { Touch } from './ui';

// Product photo zoom, the way phones do it (client, 8 Dec 2026): spread two
// fingers on a photo to zoom in, pinch to zoom out, tap to open it full
// screen. Built on react-native-gesture-handler + Reanimated, so the photo
// follows the fingers on the UI thread, without the JavaScript thread in
// between.

const MAX_SCALE = 4;
const DOUBLE_TAP_SCALE = 2.5;
const SPRING = { damping: 22, stiffness: 220, mass: 0.6 };

const clamp = (v: number, lo: number, hi: number) => {
  'worklet';
  return Math.min(hi, Math.max(lo, v));
};

// How far a photo drawn "contain" in a w x h frame, at scale s, can move
// each way before an edge of the photo comes into the frame. r = the
// photo's width / height (0 until it has loaded: then the frame's).
const limits = (s: number, w: number, h: number, r: number) => {
  'worklet';
  let iw = w;
  let ih = h;
  if (r > 0) {
    if (w / h > r) iw = h * r;
    else ih = w / r;
  }
  return {
    mx: Math.max(0, (iw * s - w) / 2),
    my: Math.max(0, (ih * s - h) / 2),
  };
};

// ---------- on the product page ----------

// One photo of the product page's gallery. Spread two fingers to zoom in
// around them (up to 4x), pinch to zoom out; it settles back when the
// fingers lift, as in Instagram. A tap opens the full-screen viewer.
// onPinchChange lets the page stop its own scrolling while two fingers are
// on the photo.
export function PagePhoto({
  uri,
  width,
  height,
  label,
  onOpen,
  onPinchChange,
}: {
  uri: string;
  width: number;
  height: number;
  label: string;
  onOpen: () => void;
  onPinchChange: (pinching: boolean) => void;
}) {
  const scale = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  // Where the fingers started, from the frame's centre.
  const originX = useSharedValue(0);
  const originY = useSharedValue(0);
  const active = useSharedValue(false);

  const pinch = usePinchGesture({
    onActivate: e => {
      originX.value = e.focalX - width / 2;
      originY.value = e.focalY - height / 2;
      active.value = true;
      scheduleOnRN(onPinchChange, true);
    },
    onUpdate: e => {
      const s = clamp(e.scale, 1, MAX_SCALE);
      // The bit of the photo that was under the fingers stays under them,
      // also when they move together.
      scale.value = s;
      x.value = e.focalX - width / 2 - originX.value * s;
      y.value = e.focalY - height / 2 - originY.value * s;
    },
    onFinalize: () => {
      scale.value = withSpring(1, SPRING);
      x.value = withSpring(0, SPRING);
      y.value = withSpring(0, SPRING);
      if (active.value) {
        active.value = false;
        scheduleOnRN(onPinchChange, false);
      }
    },
  });
  const tap = useTapGesture({
    runOnJS: true,
    onActivate: () => onOpen(),
  });
  const gesture = useCompetingGestures(pinch, tap);

  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: x.value },
      { translateY: y.value },
      { scale: scale.value },
    ],
  }));

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        style={{ width, height }}
        accessible
        accessibilityRole="imagebutton"
        accessibilityLabel={`${label}. Tap to open full screen, pinch to zoom`}
        onAccessibilityTap={onOpen}
      >
        {/* The whole photo, never cropped - its corners and edges included
            (as on the website). */}
        <Animated.Image
          source={{ uri: sizedPhoto(uri, 1600) }}
          style={[{ width, height }, style]}
          resizeMode="contain"
        />
      </Animated.View>
    </GestureDetector>
  );
}

// ---------- full screen ----------

// Full-screen product photos, as the website's full-screen view (783fe3d):
// pinch to zoom (1x-4x) around the fingers, double-tap to zoom in where
// tapped (or back out), drag with one finger to move a zoomed photo (it
// glides on and stops at its own edge, never in empty space), and swipe to
// the next photo when not zoomed in. The whole photo on the cream
// background, no black bars.
//
// With a video (the product page), it sits among the photos where the
// boutique placed it, as in the website's full-screen view: swipe from the
// video to the photos and back (client, 23 Dec 2026). It plays with sound
// and its own controls while it is the one on screen, on dark.
// start: the index among photos and video together. onClose gets the one
// on screen, so the page's gallery can show it too.
export function PhotoViewer({
  images,
  video = null,
  start,
  visible,
  onClose,
}: {
  images: string[];
  video?: VideoSlot | null;
  start: number;
  visible: boolean;
  onClose: (index: number) => void;
}) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [index, setIndex] = useState(start);
  const [zoomed, setZoomed] = useState(false);
  const videoUrl = video?.url;
  const videoAt = video?.position;
  const items = useMemo(
    () =>
      mediaItems(
        images,
        videoUrl ? { url: videoUrl, position: videoAt ?? null } : null,
      ),
    [images, videoUrl, videoAt],
  );
  const onVideo = items[index]?.kind === 'video';
  const close = () => onClose(index);

  return (
    <Modal
      visible={visible}
      animationType="fade"
      onRequestClose={close}
      statusBarTranslucent
      navigationBarTranslucent
    >
      {/* A Modal is its own window on Android: gestures need their own
          root view inside it. */}
      <GestureHandlerRootView style={styles.root}>
        <FlatList
          data={items}
          keyExtractor={(m, i) => `${i}-${m.kind}-${m.src}`}
          extraData={index}
          horizontal
          pagingEnabled
          scrollEnabled={!zoomed}
          initialScrollIndex={start}
          getItemLayout={(_, i) => ({
            length: width,
            offset: width * i,
            index: i,
          })}
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={e =>
            setIndex(Math.round(e.nativeEvent.contentOffset.x / width))
          }
          renderItem={({ item, index: at }) =>
            item.kind === 'video' ? (
              <ViewerVideo
                uri={item.src}
                poster={images[0]}
                width={width}
                height={height}
                active={at === index}
              />
            ) : (
              <ZoomableImage
                uri={item.src}
                width={width}
                height={height}
                onZoomChange={setZoomed}
              />
            )
          }
        />
        <View style={[styles.top, { top: insets.top + 8 }]}>
          <Text
            style={[styles.counter, onVideo && { color: colors.ivory }]}
            numberOfLines={1}
          >
            {index + 1} / {items.length}
            {onVideo ? null : (
              <Text style={styles.hint}>
                {'   '}
                {zoomed
                  ? 'Drag to move · double-tap to zoom out'
                  : 'Pinch or double-tap to zoom'}
              </Text>
            )}
          </Text>
          <Touch
            hitSlop={12}
            onPress={close}
            style={styles.close}
            accessibilityLabel="Close"
          >
            <X size={22} color={colors.foreground} />
          </Touch>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

// The video's page in the full-screen view: the whole video with sound and
// the player's controls, mounted only while it is the page on screen (it
// starts again when swiped back to, as on the website). While a swipe
// brings it in, its poster shows. Clear of the status bar and the phone's
// navigation bar, so the controls stay reachable.
function ViewerVideo({
  uri,
  poster,
  width,
  height,
  active,
}: {
  uri: string;
  poster?: string;
  width: number;
  height: number;
  active: boolean;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.videoPage,
        {
          width,
          height,
          paddingTop: insets.top + 56,
          paddingBottom: insets.bottom,
        },
      ]}
    >
      <View style={styles.videoBox}>
        {active ? (
          <Video
            source={{ uri }}
            style={StyleSheet.absoluteFill}
            resizeMode="contain"
            controls
            repeat
            playInBackground={false}
          />
        ) : poster ? (
          <Image
            source={{ uri: sizedPhoto(poster, 1600) }}
            style={StyleSheet.absoluteFill}
            resizeMode="contain"
          />
        ) : null}
      </View>
    </View>
  );
}

function ZoomableImage({
  uri,
  width,
  height,
  onZoomChange,
}: {
  uri: string;
  width: number;
  height: number;
  onZoomChange: (zoomed: boolean) => void;
}) {
  const scale = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  // The view when the current gesture started.
  const startScale = useSharedValue(1);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  // Where a pinch started, from the frame's centre.
  const originX = useSharedValue(0);
  const originY = useSharedValue(0);
  // The photo's own width / height, once loaded.
  const ratio = useSharedValue(0);
  const zoomedUI = useSharedValue(false);
  // Dragging is only for a zoomed photo; unzoomed, a swipe goes to the
  // list underneath (the next photo).
  const [zoomed, setZoomed] = useState(false);
  const reportZoom = (z: boolean) => {
    setZoomed(z);
    onZoomChange(z);
  };

  const markZoomed = (z: boolean) => {
    'worklet';
    if (zoomedUI.value === z) return;
    zoomedUI.value = z;
    scheduleOnRN(reportZoom, z);
  };

  // Springs to the nearest allowed view: back to the whole photo below
  // ~1x, otherwise at most 4x and no empty space past the photo's edges.
  const settle = (s: number, tx: number, ty: number) => {
    'worklet';
    if (s <= 1.02) {
      scale.value = withSpring(1, SPRING);
      x.value = withSpring(0, SPRING);
      y.value = withSpring(0, SPRING);
      markZoomed(false);
      return;
    }
    const sc = Math.min(MAX_SCALE, s);
    const { mx, my } = limits(sc, width, height, ratio.value);
    scale.value = withSpring(sc, SPRING);
    x.value = withSpring(clamp(tx, -mx, mx), SPRING);
    y.value = withSpring(clamp(ty, -my, my), SPRING);
    markZoomed(true);
  };

  const pinch = usePinchGesture({
    onActivate: e => {
      startScale.value = scale.value;
      startX.value = x.value;
      startY.value = y.value;
      originX.value = e.focalX - width / 2;
      originY.value = e.focalY - height / 2;
    },
    onUpdate: e => {
      // A little give past 1x and 4x while the fingers are down; it
      // settles back when they lift.
      const s = clamp(startScale.value * e.scale, 0.85, MAX_SCALE * 1.15);
      const px = (originX.value - startX.value) / startScale.value;
      const py = (originY.value - startY.value) / startScale.value;
      scale.value = s;
      x.value = e.focalX - width / 2 - px * s;
      y.value = e.focalY - height / 2 - py * s;
      if (s > 1.02) markZoomed(true);
    },
    onDeactivate: () => settle(scale.value, x.value, y.value),
  });

  const pan = usePanGesture({
    enabled: zoomed,
    maxPointers: 1,
    onActivate: () => {
      startX.value = x.value;
      startY.value = y.value;
    },
    onUpdate: e => {
      const { mx, my } = limits(scale.value, width, height, ratio.value);
      x.value = clamp(startX.value + e.translationX, -mx, mx);
      y.value = clamp(startY.value + e.translationY, -my, my);
    },
    onDeactivate: e => {
      // Glides on with the finger's speed and stops at the photo's edge.
      const { mx, my } = limits(scale.value, width, height, ratio.value);
      x.value = withDecay({ velocity: e.velocityX, clamp: [-mx, mx] });
      y.value = withDecay({ velocity: e.velocityY, clamp: [-my, my] });
    },
  });

  // Double tap: zoom in to 2.5x where tapped, or back out.
  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    onActivate: e => {
      if (scale.value > 1.02) {
        settle(1, 0, 0);
        return;
      }
      const ax = e.x - width / 2;
      const ay = e.y - height / 2;
      settle(
        DOUBLE_TAP_SCALE,
        ax * (1 - DOUBLE_TAP_SCALE),
        ay * (1 - DOUBLE_TAP_SCALE),
      );
    },
  });

  const gesture = useSimultaneousGestures(pinch, pan, doubleTap);

  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: x.value },
      { translateY: y.value },
      { scale: scale.value },
    ],
  }));

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View style={{ width, height }}>
        <Animated.Image
          source={{ uri }}
          resizeMode="contain"
          onLoad={e => {
            const { width: w, height: h } = e.nativeEvent.source ?? {};
            if (w && h) ratio.value = w / h;
          }}
          style={[{ width, height }, style]}
          accessibilityLabel="Product photo, pinch or double-tap to zoom"
        />
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.ivory },
  videoPage: { backgroundColor: colors.ink },
  videoBox: { flex: 1 },
  top: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  counter: {
    flex: 1,
    fontFamily: fonts.sansMedium,
    fontSize: 12,
    letterSpacing: 1.2,
    color: colors.foreground,
  },
  hint: {
    fontFamily: fonts.sans,
    letterSpacing: 0.4,
    color: colors.mutedForeground,
  },
  close: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(252,251,248,0.92)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
