import { type RefObject, useEffect, useId, useState, useSyncExternalStore } from "react";

// Videos that play by themselves - the home page's reels, cards that lead
// with their video, the product page's small Watch frame - are muted
// previews, and only a few play at once (client, 29 Dec 2026: on a phone the
// home page hung; its ten reels all played, and so downloaded, at once -
// 215 MB of video between them - and every card video in view played too).
//
// A video plays only while enough of it is on screen and it has a turn: at
// most 2 at once on a phone, 4 on a wide screen, the first ones to come on
// screen (the app does the same, src/lib/cardVideo.ts there). One without a
// turn shows its photo and has no <video> at all, so it downloads nothing.

const MAX_PHONE = 2;
const MAX_WIDE = 4;
const maxPlaying = () => (window.matchMedia?.("(min-width: 1024px)").matches ? MAX_WIDE : MAX_PHONE);

// True while at least `threshold` of the element is on screen. Never when the
// visitor asks for less motion, or the browser can't tell.
export function useInView(ref: RefObject<Element>, threshold: number): boolean {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    if (typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting && entry.intersectionRatio >= threshold - 0.01),
      { threshold },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      setInView(false);
    };
  }, [ref, threshold]);
  return inView;
}

// The queue of videos that want to play, in the order they came on screen.
let queue: string[] = [];
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
const snapshot = () => queue;
const setQueue = (next: string[]) => {
  queue = next;
  listeners.forEach((fn) => fn());
};

// Whether this video may play now: it wants to (it is on screen) and is
// among the first few that do.
export function useVideoTurn(wants: boolean): boolean {
  const id = useId();
  const current = useSyncExternalStore(subscribe, snapshot, snapshot);
  useEffect(() => {
    if (!wants) return;
    setQueue([...queue, id]);
    return () => setQueue(queue.filter((k) => k !== id));
  }, [wants, id]);
  const place = current.indexOf(id);
  return wants && place >= 0 && place < maxPlaying();
}
