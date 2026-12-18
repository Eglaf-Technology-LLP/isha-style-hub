import { Maximize2, Play, X } from 'lucide-react-native';
import { useState } from 'react';
import { Image, Modal, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Video from 'react-native-video';
import { colors, fonts } from '@/theme';
import { Touch } from './ui';

// The product video on the product page (website ProductMediaGallery):
// muted and looping while its page is on screen, with the photo underneath
// until the first frame. A tap plays it full screen, with sound.

export function GalleryVideo({
  uri,
  poster,
  width,
  height,
  playing,
  label,
  onOpen,
}: {
  uri: string;
  poster?: string;
  width: number;
  height: number;
  // Its page is the one on screen (and nothing covers it).
  playing: boolean;
  label: string;
  onOpen: () => void;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <Touch
      style={{ width, height, backgroundColor: colors.ivory }}
      onPress={onOpen}
      accessibilityLabel={`${label} video. Play full screen`}
    >
      {poster ? (
        <Image
          source={{ uri: poster }}
          style={StyleSheet.absoluteFill}
          resizeMode="contain"
        />
      ) : null}
      {/* Mounted only while its page shows: a player per page would hold
          memory for nothing. */}
      {playing && !failed ? (
        <Video
          source={{ uri }}
          style={StyleSheet.absoluteFill}
          resizeMode="contain"
          muted
          repeat
          disableFocus
          playInBackground={false}
          shutterColor="transparent"
          onError={() => setFailed(true)}
        />
      ) : null}
      <View style={styles.expand} pointerEvents="none">
        {playing && !failed ? (
          <Maximize2 size={16} color={colors.foreground} strokeWidth={1.8} />
        ) : (
          <Play size={16} color={colors.foreground} fill={colors.foreground} />
        )}
      </View>
    </Touch>
  );
}

// Phones: the video in a small frame over the photos, when it isn't first.
export function VideoFrame({
  uri,
  poster,
  playing,
  label,
  onOpen,
}: {
  uri: string;
  poster?: string;
  playing: boolean;
  label: string;
  onOpen: () => void;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <Touch
      style={styles.frame}
      onPress={onOpen}
      accessibilityLabel={`Play ${label} video`}
    >
      {poster ? (
        <Image
          source={{ uri: poster }}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
        />
      ) : null}
      {playing && !failed ? (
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
      <View style={styles.watch} pointerEvents="none">
        <Play size={10} color={colors.foreground} fill={colors.foreground} />
        <Text style={styles.watchText}>Watch</Text>
      </View>
    </Touch>
  );
}

// Full screen, with sound and the player's controls.
export function VideoViewer({
  uri,
  visible,
  onClose,
}: {
  uri: string;
  visible: boolean;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal
      visible={visible}
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.viewer}>
        {visible ? (
          <Video
            source={{ uri }}
            style={StyleSheet.absoluteFill}
            resizeMode="contain"
            controls
            repeat
            playInBackground={false}
          />
        ) : null}
        <Touch
          hitSlop={10}
          onPress={onClose}
          style={[styles.close, { top: insets.top + 12 }]}
          accessibilityLabel="Close video"
        >
          <X size={22} color={colors.ivory} strokeWidth={1.8} />
        </Touch>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  expand: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(252,251,248,0.9)',
  },
  frame: {
    position: 'absolute',
    left: 12,
    bottom: 12,
    width: 96,
    height: 128,
    overflow: 'hidden',
    backgroundColor: colors.ink,
    borderWidth: 2,
    borderColor: 'rgba(252,251,248,0.9)',
  },
  watch: {
    position: 'absolute',
    bottom: 8,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(252,251,248,0.95)',
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  watchText: {
    fontFamily: fonts.sansMedium,
    fontSize: 10,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    color: colors.foreground,
  },
  viewer: { flex: 1, backgroundColor: colors.ink },
  close: {
    position: 'absolute',
    right: 16,
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
