import { useIsFocused } from '@react-navigation/native';
import {
  type RefObject,
  useEffect,
  useId,
  useState,
  useSyncExternalStore,
} from 'react';
import { AppState, type HostInstance, useWindowDimensions } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

// For a product card that leads with its video (website ProductCard's
// CardVideo): it plays, muted and looping, while at least 40% of the card
// is on screen, and pauses when it scrolls away. The website asks the
// browser (IntersectionObserver); here the card measures where it is a
// couple of times a second, and only while its page is the open one, the
// app is in front and the phone doesn't ask for less motion. Few cards lead
// with a video (49 of 1,168 live products, 23 Dec 2026), so few measure.

const CHECK_MS = 500;

export function useOnScreen(
  ref: RefObject<HostInstance | null>,
  threshold: number,
): boolean {
  const focused = useIsFocused();
  const reduceMotion = useReducedMotion();
  const { width, height } = useWindowDimensions();
  const [appActive, setAppActive] = useState(
    AppState.currentState === 'active',
  );
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const sub = AppState.addEventListener('change', state =>
      setAppActive(state === 'active'),
    );
    return () => sub.remove();
  }, []);

  const watching = focused && appActive && !reduceMotion;
  useEffect(() => {
    if (!watching) {
      setShown(false);
      return;
    }
    let alive = true;
    const check = () =>
      ref.current?.measureInWindow((x, y, w, h) => {
        if (!alive) return;
        if (!w || !h) return setShown(false);
        const seenW = Math.min(x + w, width) - Math.max(x, 0);
        const seenH = Math.min(y + h, height) - Math.max(y, 0);
        setShown(
          seenW > 0 && seenH > 0 && (seenW * seenH) / (w * h) >= threshold,
        );
      });
    check();
    const timer = setInterval(check, CHECK_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [watching, ref, threshold, width, height]);

  return watching && shown;
}

// At most two card videos play at once, the first two to come on screen: a
// phone has only so many video decoders, and each player holds memory.
// The website has no such limit; on a phone two columns can show several.
const MAX_PLAYING = 2;
let waiting: string[] = [];
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
const snapshot = () => waiting;
const set = (next: string[]) => {
  waiting = next;
  listeners.forEach(fn => fn());
};

export function useVideoTurn(wants: boolean): boolean {
  const id = useId();
  const queue = useSyncExternalStore(subscribe, snapshot);
  useEffect(() => {
    if (!wants) return;
    set([...waiting, id]);
    return () => set(waiting.filter(k => k !== id));
  }, [wants, id]);
  const place = queue.indexOf(id);
  return wants && place >= 0 && place < MAX_PLAYING;
}
