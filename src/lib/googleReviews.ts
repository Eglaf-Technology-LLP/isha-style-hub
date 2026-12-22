import { useMemo } from 'react';
import { CONFIG } from '@/config';
import {
  GoogleRating,
  GoogleReviews,
  useStoreHome,
  useStoreSummary,
} from '@/lib/catalog';
import { formatINR } from '@/lib/format';
import { DEMO_RATING, googleReviewsDemo } from '@/lib/googleReviewsDemo';

// AllBoutiqs' Google rating and reviews (the website's googleRatingData.ts
// and home/GoogleReviews.tsx on Stage-allboutiqs.com-Main, 18-22 Dec 2026).
// Real ones come with storefront_home / storefront_summary; a stage build
// shows the sample ones instead (CONFIG.reviewsDemo).

// A word for a good rating, none below 4.
export function ratingWord(rating: number): string | null {
  if (rating >= 4.5) return 'Excellent';
  if (rating >= 4) return 'Very good';
  return null;
}

// "1 review", "1,250 reviews"
export function reviewCount(total: number): string {
  return `${formatINR(Math.round(total)).replace('₹', '')} ${
    total === 1 ? 'review' : 'reviews'
  }`;
}

// The reviews for the "Loved by our customers" section and the strip under
// the home banner, or null: hidden until there is at least one.
export function useGoogleReviews(): GoogleReviews | null {
  const { data: home } = useStoreHome();
  return useMemo(() => {
    const g = CONFIG.reviewsDemo
      ? googleReviewsDemo(home)
      : home?.googleReviews ?? null;
    return g && g.reviews.length > 0 ? g : null;
  }, [home]);
}

// The rating for the product page badge, from storefront_summary, or null
// before the first sync.
export function useGoogleRating(): GoogleRating | null {
  const { data } = useStoreSummary();
  return CONFIG.reviewsDemo ? DEMO_RATING : data?.googleRating ?? null;
}

// Google's photo links (googleusercontent.com) take the size after "=": ask
// for the size shown. Other links are used as they are.
export function googlePhotoUrl(url: string, px: number): string {
  const host = /^https?:\/\/([^/?#]+)/i.exec(url)?.[1]?.toLowerCase();
  if (!host?.endsWith('googleusercontent.com') || url.includes('?')) {
    return url;
  }
  const eq = url.lastIndexOf('=');
  return `${eq > url.lastIndexOf('/') ? url.slice(0, eq) : url}=s${px}`;
}
