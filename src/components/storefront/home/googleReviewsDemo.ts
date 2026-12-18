import type { GoogleRating, GoogleReviews, StoreHome } from "@/hooks/useStorefront";
import { mediaCopyUrl } from "@/lib/mediaStorage";

// Local preview of the Google reviews section, before real reviews come
// from Google: open http://localhost:8080/?reviews-demo while `npm run dev`
// runs. The reviews below are made up. The photos and the video are the
// shop's own product media, from the home page data.
//
// Development only: GoogleReviews calls this behind import.meta.env.DEV,
// so a production build leaves this file out (checked with a build on
// 19 Dec 2026).
function reviewsDemoOn(): boolean {
  return typeof window !== "undefined" && new URLSearchParams(window.location.search).has("reviews-demo");
}

const DEMO_RATING: GoogleRating = { rating: 4.6, total: 87, mapsUrl: "https://maps.google.com" };

// The product page badge's sample rating (?reviews-demo on a product page).
export function demoGoogleRating(): GoogleRating | null {
  return reviewsDemoOn() ? DEMO_RATING : null;
}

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

  return {
    ...DEMO_RATING,
    writeUrl: "https://maps.google.com",
    reviews: [
      {
        id: "demo-1",
        name: "Sample Reviewer",
        photo: null,
        rating: 5,
        text:
          "Ordered a Banarasi saree for my sister's wedding. The fabric and the zari work were exactly like the photos, and the boutique packed it beautifully. Delivery came two days early. The colour is rich and the fall is lovely - everyone at the function asked where it was from. Will order again for the reception.",
        photos: [
          ...photos(0, 3),
          ...(reel?.video_url ? [{ thumb: reel.images[0] ?? pic(3), video: reel.video_url, label: "Video" }] : []),
          ...photos(4, 2),
        ],
        at: daysAgo(2),
      },
      {
        id: "demo-2",
        name: "Demo Customer",
        photo: null,
        rating: 4,
        text: "Good collection of kurta sets and the sizes were right. Took a little longer to arrive than I expected.",
        photos: [],
        at: daysAgo(9),
      },
      {
        id: "demo-3",
        name: "Test Shopper",
        photo: null,
        rating: 1,
        text: "",
        photos: [],
        at: daysAgo(15),
      },
      {
        id: "demo-4",
        name: "Preview User",
        photo: null,
        rating: 5,
        text: "",
        photos: photos(6, 1),
        at: daysAgo(30),
      },
      {
        id: "demo-5",
        name: "Example Buyer",
        photo: null,
        rating: 3,
        text: "Lehenga bahut sundar tha, lekin blouse ki fitting thodi loose thi. Alteration ke baad perfect ho gaya.",
        photos: photos(7, 2),
        at: daysAgo(60),
      },
      {
        id: "demo-6",
        name: "Sample Two",
        photo: null,
        rating: 2,
        text: "The colour was a little lighter than in the photo.",
        photos: [],
        at: daysAgo(120),
      },
    ],
  };
}
