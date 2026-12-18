// Where a product's video sits among its photos, for shoppers (website
// src/lib/productMedia.ts). video_position = photos shown before the video
// (0 = video first, null = after the photos); older products only have
// video_is_primary.

export interface ProductVideoFields {
  video_url?: string | null;
  video_status?: string | null;
  video_is_primary?: boolean | null;
  video_position?: number | null;
}

export interface VideoSlot {
  url: string;
  position: number | null;
}

// The video shoppers may see (approved only), or null.
export function shopperVideo(
  p: ProductVideoFields | null | undefined,
): VideoSlot | null {
  if (!p?.video_url || p.video_status !== 'approved') return null;
  return {
    url: p.video_url,
    position: p.video_position ?? (p.video_is_primary ? 0 : null),
  };
}

export type MediaItem =
  | { kind: 'image'; src: string; imageIndex: number }
  | { kind: 'video'; src: string };

// The photos with the video placed where the boutique put it.
export function mediaItems(
  images: string[],
  video: VideoSlot | null,
): MediaItem[] {
  const list: MediaItem[] = images.map((src, imageIndex) => ({
    kind: 'image',
    src,
    imageIndex,
  }));
  if (video) {
    const at =
      video.position == null
        ? list.length
        : Math.min(Math.max(0, video.position), list.length);
    list.splice(at, 0, { kind: 'video', src: video.url });
  }
  return list;
}
