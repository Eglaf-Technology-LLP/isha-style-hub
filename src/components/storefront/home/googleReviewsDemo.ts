import type { GoogleRating, GoogleReviews, StoreHome } from "@/hooks/useStorefront";
import { mediaCopyUrl } from "@/lib/mediaStorage";

// Design preview of the Google reviews section, before real reviews come
// from Google. The reviews below are SAMPLE text for the client's design
// approval (21 Dec 2026), not real reviews; the section says so in a
// "Sample reviews" tag. The photos and the video are the shop's own product
// media, from the home page data.
//
// Only where REVIEWS_DEMO_ALLOWED is true:
// - with VITE_REVIEWS_DEMO="true" (set only in the stage branch's
//   .env.production and .env.development): the stage site and `npm run dev`
//   show them on every visit, no ?reviews-demo needed (client, 21 Dec 2026);
// - `npm run dev` without that line: with ?reviews-demo on the home page or
//   a product page.
// A live build has neither, so the check folds to false there and the
// sample reviews are never shown on allboutiqs.com.
const DEMO_BUILD = import.meta.env.VITE_REVIEWS_DEMO === "true";
export const REVIEWS_DEMO_ALLOWED = import.meta.env.DEV || DEMO_BUILD;

function reviewsDemoOn(): boolean {
  if (DEMO_BUILD) return true;
  return typeof window !== "undefined" && new URLSearchParams(window.location.search).has("reviews-demo");
}

// 17 five-star and 3 four-star reviews: 4.85, shown as 4.9.
const DEMO_RATING: GoogleRating = { rating: 4.9, total: 20, mapsUrl: "https://maps.google.com" };

// The product page badge's sample rating.
export function demoGoogleRating(): GoogleRating | null {
  return reviewsDemoOn() ? DEMO_RATING : null;
}

// [name, stars, text, days ago]
const SAMPLE: [string, number, string, number][] = [
  ["Aarav Sharma", 5, "Amazing collection of ethnic wear. The designs are beautiful and the quality is excellent. Highly recommended!", 1],
  ["Priya Patel", 5, "Loved shopping on AllBoutiqs. So many beautiful sarees and lehengas available in one place.", 2],
  ["Ananya Verma", 5, "Very nice shopping experience. The products look elegant and the collection is impressive.", 3],
  ["Rohan Mehta", 5, "Great platform to discover beautiful boutique collections. Easy to browse and user friendly.", 5],
  ["Sneha Gupta", 5, "Beautiful designs and a wonderful variety of traditional outfits. Absolutely loved it!", 6],
  ["Kavya Shah", 5, "Found some gorgeous ethnic outfits here. The collection is unique and stylish.", 8],
  ["Rahul Agarwal", 4, "Nice shopping experience with a good variety of fashion products. Would love to explore more.", 10],
  ["Meera Joshi", 5, "AllBoutiqs has a lovely collection. Perfect place to explore traditional and modern fashion.", 12],
  ["Ishita Singh", 5, "Beautiful outfits, attractive designs and a smooth website experience. Loved it!", 14],
  ["Vikram Desai", 5, "A great platform for discovering different boutiques and their amazing collections.", 17],
  ["Pooja Reddy", 5, "Really impressed with the variety of sarees and ethnic wear. Great designs!", 20],
  ["Neha Kapoor", 4, "Good collection and easy navigation. There are many beautiful options to choose from.", 23],
  ["Arjun Malhotra", 5, "A wonderful marketplace for boutique fashion. The product categories are very well organised.", 26],
  ["Diya Thakur", 5, "Loved the trendy and traditional collection. A great destination for ethnic fashion.", 30],
  ["Simran Kaur", 5, "Amazing variety and beautiful fashion choices. Definitely worth exploring!", 34],
  ["Karan Joshi", 4, "Nice platform with attractive product collections and a clean shopping experience.", 38],
  ["Riya Mishra", 5, "Found some really beautiful outfit designs. AllBoutiqs makes boutique shopping easier.", 45],
  ["Aditya Rao", 5, "Great concept and lovely fashion collections. Looking forward to exploring more products.", 52],
  ["Nisha Jain", 5, "Beautiful collection for festive and wedding shopping. So many elegant designs!", 60],
  ["Tanya Bose", 5, "A lovely online boutique marketplace with stylish collections. Really nice experience!", 70],
];

export function googleReviewsDemo(home: StoreHome | undefined): GoogleReviews | null {
  if (!reviewsDemoOn()) return null;

  const products = [...(home?.newest ?? []), ...(home?.handpicked ?? [])];
  // The 720 px copy where there is one: the full photos are ~600 KB each.
  const pics = products.flatMap((p) => p.images.slice(0, 1)).filter(Boolean).map((u) => mediaCopyUrl(u, 720) ?? u);
  const pic = (i: number) => pics[i % Math.max(pics.length, 1)];
  const reel = home?.reels.find((p) => p.video_url);
  const daysAgo = (d: number) => new Date(Date.now() - d * 864e5).toISOString();
  const photos = (from: number, count: number) =>
    pics.length === 0 ? [] : Array.from({ length: count }, (_, i) => ({ thumb: pic(from + i), video: null, label: null }));

  // A few reviews carry photos (and one a video), so the design shows how
  // a review with pictures looks.
  const media: Record<number, GoogleReviews["reviews"][number]["photos"]> = {
    1: [
      ...photos(0, 3),
      ...(reel?.video_url ? [{ thumb: reel.images[0] ?? pic(3), video: reel.video_url, label: "Video" }] : []),
    ],
    5: photos(4, 2),
    10: photos(6, 1),
    18: photos(7, 2),
  };

  return {
    ...DEMO_RATING,
    writeUrl: "https://maps.google.com",
    reviews: SAMPLE.map(([name, rating, text, days], i) => ({
      id: `sample-${i + 1}`,
      name,
      photo: null,
      rating,
      text,
      photos: media[i] ?? [],
      at: daysAgo(days),
    })),
  };
}
