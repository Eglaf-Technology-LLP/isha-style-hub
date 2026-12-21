import { useStoreSummary, type GoogleRating } from "@/hooks/useStorefront";
import { REVIEWS_DEMO_ALLOWED, demoGoogleRating } from "./home/googleReviewsDemo";

// AllBoutiqs' Google rating, and the words around it - for GoogleRating.tsx
// and home/GoogleReviews.tsx (kept apart from the components so fast
// refresh keeps working).

// A word for a good rating, none below 4.
export function ratingWord(rating: number): string | null {
  if (rating >= 4.5) return "Excellent";
  if (rating >= 4) return "Very good";
  return null;
}

export function reviewCount(total: number): string {
  return `${total.toLocaleString("en-IN")} ${total === 1 ? "review" : "reviews"}`;
}

// AllBoutiqs' Google rating from storefront_summary, which the header loads
// on every shop page (so no extra request), or null before the first sync.
// In a stage build, or with ?reviews-demo in `npm run dev`, a sample rating
// for the design preview; never in a live build.
export function useGoogleRating(): GoogleRating | null {
  const { data } = useStoreSummary();
  const demo = REVIEWS_DEMO_ALLOWED ? demoGoogleRating() : null;
  return demo ?? data?.googleRating ?? null;
}
