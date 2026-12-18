// Google reviews for the home page: turns what the Google Business Profile
// API (v4 accounts.locations.reviews.list) sends into google_reviews rows.
// No Deno or network here, so it can be checked on its own.

// The parts of a v4 Review this uses.
export interface GoogleApiReview {
  reviewId?: string;
  reviewer?: { displayName?: string; profilePhotoUrl?: string; isAnonymous?: boolean };
  starRating?: string; // STAR_RATING_UNSPECIFIED | ONE | ... | FIVE
  comment?: string;
  createTime?: string;
  updateTime?: string;
  reviewReply?: { comment?: string };
  reviewMediaItems?: { thumbnailUrl?: string; videoUrl?: string; thumbnailLabel?: string }[];
}

export interface ReviewPhoto {
  thumb: string;
  video: string | null;
  label: string | null;
}

export interface GoogleReviewRow {
  review_id: string;
  reviewer_name: string;
  reviewer_photo: string | null;
  rating: number;
  comment: string;
  photos: ReviewPhoto[];
  reply: string | null;
  created_at: string;
  updated_at: string;
  synced_at: string;
}

const STARS: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };

export function starsFromGoogle(starRating: string | undefined): number {
  return STARS[starRating ?? ""] ?? 0;
}

const TRANSLATED = "(Translated by Google)";
const ORIGINAL = "(Original)";

// Google adds its own translation to a review written in another language:
//   "(Translated by Google) <English>\n\n(Original)\n<as written>"
// or, the other way round, "<as written>\n\n(Translated by Google)\n<...>".
// The home page shows what the customer wrote.
export function reviewText(comment: string | undefined): string {
  const text = (comment ?? "").trim();
  if (text.startsWith(TRANSLATED)) {
    const at = text.indexOf(ORIGINAL);
    return at === -1 ? text.slice(TRANSLATED.length).trim() : text.slice(at + ORIGINAL.length).trim();
  }
  const at = text.indexOf(TRANSLATED);
  return at > 0 ? text.slice(0, at).trim() : text;
}

// One row per review that has a known star rating; null for the rest
// (STAR_RATING_UNSPECIFIED, or no id). syncedAt marks the run, so rows the
// run didn't see can be cleared afterwards (reviews deleted on Google).
export function reviewRow(r: GoogleApiReview, syncedAt: string): GoogleReviewRow | null {
  const rating = starsFromGoogle(r.starRating);
  if (!r.reviewId || rating === 0) return null;
  const anonymous = r.reviewer?.isAnonymous === true;
  const created = r.createTime ?? r.updateTime ?? syncedAt;
  return {
    review_id: r.reviewId,
    reviewer_name: (!anonymous && r.reviewer?.displayName?.trim()) || "A Google user",
    reviewer_photo: (!anonymous && r.reviewer?.profilePhotoUrl) || null,
    rating,
    comment: reviewText(r.comment),
    photos: (r.reviewMediaItems ?? [])
      .filter((m) => !!m.thumbnailUrl)
      .map((m) => ({ thumb: m.thumbnailUrl!, video: m.videoUrl || null, label: m.thumbnailLabel?.trim() || null })),
    reply: r.reviewReply?.comment?.trim() || null,
    created_at: created,
    updated_at: r.updateTime ?? created,
    synced_at: syncedAt,
  };
}

// "accounts/123/locations/456" - the form the v4 reviews endpoint takes.
export const LOCATION_PATTERN = /^accounts\/[^/]+\/locations\/[^/]+$/;
