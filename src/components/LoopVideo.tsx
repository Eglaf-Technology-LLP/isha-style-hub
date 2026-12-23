import { StyleSheet, View } from 'react-native';
import Video from 'react-native-video';

// A muted, looping video that fills its parent: reels, cards, the hero
// banner and the product page's video frames. Mount it only while it should
// play; put a photo underneath for the time before its first frame.
//
// It never takes a touch. On Android the player's native view keeps a tap
// for itself, so a reel or frame around a playing video didn't open (the
// one next to it, showing only its photo, did - client, 23 Dec 2026). The
// wrapper with pointerEvents "none" passes every tap to what is around it.
export function LoopVideo({
  uri,
  resizeMode = 'cover',
  onError,
}: {
  uri: string;
  resizeMode?: 'cover' | 'contain';
  onError?: () => void;
}) {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Video
        source={{ uri }}
        style={StyleSheet.absoluteFill}
        resizeMode={resizeMode}
        muted
        repeat
        disableFocus
        playInBackground={false}
        shutterColor="transparent"
        onError={onError}
      />
    </View>
  );
}
