import { ChevronRight, Star } from "lucide-react";
import { GoogleIcon } from "@/components/BrandIcons";
import { cn } from "@/lib/utils";
import { ratingWord, reviewCount, useGoogleRating } from "./googleRatingData";

// AllBoutiqs' Google rating and reviews in Google's own look - the "G",
// "Google" in its colours, yellow stars - so shoppers see at once that they
// come from Google (client, 19 Dec 2026). Shared by the home page section
// (home/GoogleReviews.tsx) and the product page badge below.

// Google's star yellow.
const STAR_YELLOW = "text-[#FBBC04]";

// Five stars in Google's yellow, the filled part as wide as the rating
// (4.6 fills 92%).
export function GoogleStars({
  rating,
  className,
  starClassName,
}: {
  rating: number;
  className?: string;
  starClassName?: string;
}) {
  const value = Math.max(0, Math.min(5, rating));
  const row = (tone: string) => (
    <span className={cn("flex", tone)}>
      {[0, 1, 2, 3, 4].map((i) => (
        <Star
          key={i}
          className={cn("shrink-0 fill-current", starClassName)}
          strokeWidth={0}
        />
      ))}
    </span>
  );
  return (
    <span
      role="img"
      aria-label={`Rated ${Number.isInteger(value) ? value : value.toFixed(1)} out of 5`}
      // w-fit: in a card (a flex column) it would stretch to the card's
      // width, and the yellow part's % would be of that width, not the stars'.
      className={cn("relative inline-flex w-fit", className)}
    >
      {row("text-foreground/15")}
      <span
        className="absolute inset-y-0 left-0 overflow-hidden"
        style={{ width: `${(value / 5) * 100}%` }}
      >
        {row(STAR_YELLOW)}
      </span>
    </span>
  );
}

// "Google" in its own colours.
const GOOGLE_LETTERS: [string, string][] = [
  ["G", "#4285F4"],
  ["o", "#EA4335"],
  ["o", "#FBBC05"],
  ["g", "#4285F4"],
  ["l", "#34A853"],
  ["e", "#EA4335"],
];

export function GoogleWordmark({ className }: { className?: string }) {
  return (
    <span className={cn("font-medium tracking-tight", className)}>
      <span className="sr-only">Google</span>
      {GOOGLE_LETTERS.map(([letter, color], i) => (
        <span key={i} aria-hidden style={{ color }}>
          {letter}
        </span>
      ))}
    </span>
  );
}

// Product page, under Buy Now: "AllBoutiqs is rated 4.6 on Google",
// the stars and the number of reviews. It is the shop's rating, not the
// piece's - said in words so no one takes it for the product's own. Opens
// the Google Maps listing in a new tab, so the product page stays open.
// Hidden until there are Google reviews.
export function GoogleRatingBadge({ className }: { className?: string }) {
  const g = useGoogleRating();
  if (!g) return null;
  const word = ratingWord(g.rating);

  const body = (
    <>
      <span aria-hidden className="flex h-1">
        <span className="flex-1 bg-[#4285F4]" />
        <span className="flex-1 bg-[#EA4335]" />
        <span className="flex-1 bg-[#FBBC05]" />
        <span className="flex-1 bg-[#34A853]" />
      </span>
      <span className="flex items-center gap-3 px-4 py-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white shadow-[0_2px_8px_rgba(0,0,0,0.12)]">
          <GoogleIcon className="h-6 w-6" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm leading-snug text-foreground">
            <span className="font-semibold">AllBoutiqs</span> is rated{" "}
            <strong className="font-semibold">{g.rating.toFixed(1)}</strong> on{" "}
            <GoogleWordmark />
          </span>
          <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <GoogleStars rating={g.rating} starClassName="h-3.5 w-3.5" />
            <span className="text-xs text-muted-foreground">
              {reviewCount(g.total)}
              {word && ` · ${word}`}
            </span>
          </span>
        </span>
        {g.mapsUrl && (
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
        )}
      </span>
    </>
  );
  const box = cn(
    "group block overflow-hidden border border-border bg-white",
    className,
  );

  // return g.mapsUrl ? (
  //   <a
  //     href={g.mapsUrl}
  //     target="_blank"
  //     rel="noopener noreferrer"
  //     aria-label={`AllBoutiqs is rated ${g.rating.toFixed(1)} out of 5 on Google, ${reviewCount(g.total)}. Opens Google in a new tab.`}
  //     className={cn(box, "transition-shadow hover:shadow-md")}
  //   >
  //     {body}
  //   </a>
  // ) : (
  //   <div className={box}>{body}</div>
  // );

  return (
    <a
      href="#google-reviews"
      aria-label="Jump to Google Reviews"
      className={cn(box, "cursor-pointer transition-shadow hover:shadow-md")}
    >
      {body}
    </a>
  );
}
