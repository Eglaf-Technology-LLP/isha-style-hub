import { useRef } from "react";
import { getOptimizedImageUrl } from "@/lib/imageUrl";
import { useInView, useVideoTurn } from "@/lib/videoTurn";
import { cn } from "@/lib/utils";

// A muted, looping video preview that fills its (positioned) parent: the
// home page's reels, a card that leads with its video, the product page's
// Watch frame. Its photo shows until it has a turn to play (src/lib/
// videoTurn.ts); only then is there a <video>, so a preview that isn't
// playing downloads nothing.
export function PreviewVideo({
  src,
  poster,
  label,
  threshold = 0.4,
  fit = "cover",
}: {
  src: string;
  // The photo shown while it doesn't play (the original; its smaller copy is used).
  poster?: string | null;
  label: string;
  // How much of it must be on screen to play.
  threshold?: number;
  fit?: "cover" | "contain";
}) {
  const box = useRef<HTMLDivElement>(null);
  const playing = useVideoTurn(useInView(box, threshold));
  const still = poster ? getOptimizedImageUrl(poster, { width: 720 }) ?? poster : undefined;
  const fitClass = fit === "cover" ? "object-cover" : "object-contain";
  return (
    <div ref={box} className="absolute inset-0">
      {still && (
        <img
          src={still}
          alt=""
          loading="lazy"
          decoding="async"
          className={cn("absolute inset-0 h-full w-full", fitClass)}
        />
      )}
      {playing && (
        <video
          src={src}
          poster={still}
          autoPlay
          muted
          loop
          playsInline
          aria-label={`${label} video`}
          className={cn("absolute inset-0 h-full w-full", fitClass)}
        />
      )}
    </div>
  );
}
