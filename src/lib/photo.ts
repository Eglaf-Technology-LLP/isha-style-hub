import { CONFIG } from '@/config';

// The smaller copy of a shop photo to show at about `width` px (client,
// 29 Dec 2026: the app hung on phones; a card's original photo was
// 600-700 KB, its 720 px copy 17-29 KB).
//
// A photo uploaded to R2 gets copies at 720 and 1600 px, found from its
// name alone (website src/lib/mediaStorage.ts mediaCopyUrl, named by
// supabase/functions/_shared/r2.ts):
//   <folder>/<id>.sw.jpg  ->  <folder>/<id>.w720.webp, <folder>/<id>.w1600.webp
//   <folder>/<id>.sj.jpg  ->  <folder>/<id>.w720.jpg,  <folder>/<id>.w1600.jpg
// Anything else is returned as it is: a photo kept without copies, one on
// Supabase Storage (stage, older uploads), an outside link, a video, or a
// width above every copy.
// Cards, tiles, thumbnails and posters ask for 720; the product page's
// gallery for 1600; the full-screen zoom keeps the original.
const WIDTHS = [720, 1600] as const;
const COPY_EXT: Record<string, string> = { sw: 'webp', sj: 'jpg' };
const COPIES_NAME = /^(.+)\.(sw|sj)\.[a-z0-9]+$/;
const MEDIA_PREFIX = `${CONFIG.mediaBaseUrl}/`;

export function sizedPhoto(url: string, width: number): string;
export function sizedPhoto(
  url: string | null | undefined,
  width: number,
): string | null | undefined;
export function sizedPhoto(
  url: string | null | undefined,
  width: number,
): string | null | undefined {
  if (!url || !url.startsWith(MEDIA_PREFIX)) return url;
  const m = COPIES_NAME.exec(url);
  const copy = WIDTHS.find(w => width <= w);
  if (!m || !copy) return url;
  return `${m[1]}.w${copy}.${COPY_EXT[m[2]]}`;
}
