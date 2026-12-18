import { useState, type ImgHTMLAttributes, type KeyboardEvent } from "react";
import { formatDistanceToNowStrict } from "date-fns";
import { ChevronLeft, ChevronRight, Play, Star } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { GoogleIcon } from "@/components/BrandIcons";
import { useStoreHome, type GoogleReview } from "@/hooks/useStorefront";
import { cn } from "@/lib/utils";
import { SectionHeading } from "../SectionHeading";
import { Rail } from "../Rail";
import { googleReviewsDemo } from "./googleReviewsDemo";

// "Loved by our customers" (client, 18 Dec 2026): AllBoutiqs' reviews on
// Google - who wrote it, the stars, what they wrote and any photos or
// videos they added - with the overall rating and the number of reviews.
// Copied from Google every 3 hours (google-reviews-sync); the 12 newest
// reviews of every rating come with storefront_home (client, 18 Dec 2026:
// all reviews, not only 4 and 5 stars). The rating and count are Google's
// own, over every review. Hidden until the first sync.
export function GoogleReviews() {
  const { data: home } = useStoreHome();
  const [viewing, setViewing] = useState<{ review: GoogleReview; index: number } | null>(null);
  // Local preview with sample reviews (?reviews-demo, `npm run dev` only).
  const demo = import.meta.env.DEV ? googleReviewsDemo(home) : null;
  const g = demo ?? home?.googleReviews;
  if (!g || g.reviews.length === 0) return null;

  return (
    <section className="py-16 md:py-24">
      <div className="store-container grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)] lg:items-center lg:gap-14">
        <div>
          {demo && (
            <p className="mb-6 inline-block bg-primary px-3 py-1.5 text-[11px] font-medium uppercase tracking-[0.18em] text-primary-foreground">
              Sample reviews - local preview only
            </p>
          )}
          <SectionHeading eyebrow="Google reviews" title="Loved by" accent="our customers" className="mb-0 md:mb-0" />
          <div className="mt-8 flex items-center gap-4">
            <span className="font-serif text-6xl leading-none text-foreground">{g.rating.toFixed(1)}</span>
            <div>
              <Stars rating={g.rating} starClassName="h-5 w-5" />
              <p className="mt-1.5 flex items-center gap-1.5 text-sm text-muted-foreground">
                <GoogleIcon className="h-4 w-4 shrink-0" />
                {g.total.toLocaleString("en-IN")} {g.total === 1 ? "review" : "reviews"} on Google
              </p>
            </div>
          </div>
          {(g.mapsUrl || g.writeUrl) && (
            <div className="mt-8 flex flex-wrap gap-3">
              {g.mapsUrl && (
                <a
                  href={g.mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-11 items-center border border-foreground/30 px-6 text-[11px] font-medium uppercase tracking-[0.22em] text-foreground transition-colors hover:border-primary hover:bg-primary hover:text-primary-foreground"
                >
                  See all reviews
                </a>
              )}
              {g.writeUrl && (
                <a
                  href={g.writeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-11 items-center bg-maroon-deep px-6 text-[11px] font-medium uppercase tracking-[0.22em] text-ivory transition-colors hover:bg-primary"
                >
                  Write a review
                </a>
              )}
            </div>
          )}
        </div>
        <Rail className="min-w-0" itemClassName="basis-[86%] sm:basis-[48%] xl:basis-[32%]">
          {g.reviews.map((r) => (
            <ReviewCard key={r.id} review={r} onOpenPhoto={(index) => setViewing({ review: r, index })} />
          ))}
        </Rail>
      </div>
      {viewing && (
        <PhotoViewer
          review={viewing.review}
          index={viewing.index}
          onIndex={(index) => setViewing({ review: viewing.review, index })}
          onClose={() => setViewing(null)}
        />
      )}
    </section>
  );
}

function ReviewCard({ review, onOpenPhoto }: { review: GoogleReview; onOpenPhoto: (index: number) => void }) {
  const [expanded, setExpanded] = useState(false);
  const long = review.text.length > 220 || review.text.split("\n").length > 5;
  const shown = review.photos.slice(0, 4);
  const more = review.photos.length - shown.length;

  return (
    <article className="flex h-full flex-col border border-foreground/10 bg-ivory p-6 md:p-7">
      <div className="flex items-center gap-3">
        <Avatar name={review.name} photo={review.photo} />
        <div className="min-w-0">
          <p className="truncate font-medium text-foreground">{review.name}</p>
          <p className="text-xs text-muted-foreground">{whenWritten(review.at)}</p>
        </div>
        <GoogleIcon className="ml-auto h-5 w-5 shrink-0" />
      </div>
      <Stars rating={review.rating} className="mt-4" starClassName="h-4 w-4" />
      {review.text && (
        <>
          <p
            className={cn(
              "mt-3 whitespace-pre-line text-[15px] leading-relaxed text-foreground/80",
              !expanded && "line-clamp-5",
            )}
          >
            {review.text}
          </p>
          {long && (
            <button
              type="button"
              onClick={() => setExpanded((e) => !e)}
              className="mt-2 self-start text-[11px] font-medium uppercase tracking-[0.18em] text-primary hover:underline"
            >
              {expanded ? "Show less" : "Read more"}
            </button>
          )}
        </>
      )}
      {shown.length > 0 && (
        <div className="mt-auto flex gap-2 pt-5">
          {shown.map((p, i) => (
            <button
              key={p.thumb}
              type="button"
              onClick={() => onOpenPhoto(i)}
              aria-label={`Open ${p.video ? "video" : "photo"} ${i + 1} of ${review.photos.length} from ${review.name}`}
              className="relative h-16 w-16 shrink-0 overflow-hidden bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <GooglePhoto src={p.thumb} size={160} alt="" className="h-full w-full object-cover" />
              {p.video && (
                <span className="absolute inset-0 flex items-center justify-center bg-ink/30">
                  <Play className="h-5 w-5 fill-ivory text-ivory" />
                </span>
              )}
              {i === shown.length - 1 && more > 0 && (
                <span className="absolute inset-0 flex items-center justify-center bg-ink/60 text-sm font-medium text-ivory">
                  +{more}
                </span>
              )}
            </button>
          ))}
        </div>
      )}
    </article>
  );
}

// A review's photos and videos, one at a time, with arrows (and the arrow
// keys) when there are several.
function PhotoViewer({
  review,
  index,
  onIndex,
  onClose,
}: {
  review: GoogleReview;
  index: number;
  onIndex: (index: number) => void;
  onClose: () => void;
}) {
  const count = review.photos.length;
  const photo = review.photos[index];
  if (!photo) return null;
  const go = (step: number) => onIndex((index + step + count) % count);
  const onKeyDown = (e: KeyboardEvent) => {
    if (count < 2) return;
    if (e.key === "ArrowLeft") go(-1);
    if (e.key === "ArrowRight") go(1);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        onKeyDown={onKeyDown}
        className="max-w-3xl gap-0 border-0 bg-ink p-0 text-ivory sm:rounded-none [&>button:last-child]:z-10 [&>button:last-child]:rounded-full [&>button:last-child]:bg-ink/70 [&>button:last-child]:p-1.5 [&>button:last-child]:text-ivory [&>button:last-child]:opacity-100"
      >
        <DialogTitle className="sr-only">{review.name}'s photos on Google</DialogTitle>
        <DialogDescription className="sr-only">
          {photo.video ? "Video" : "Photo"} {index + 1} of {count}
        </DialogDescription>
        <div className="relative flex h-[min(80vh,640px)] items-center justify-center">
          {photo.video ? (
            <video
              key={photo.video}
              src={photo.video}
              poster={googlePhotoUrl(photo.thumb, 1200)}
              controls
              autoPlay
              playsInline
              className="h-full w-full object-contain"
            />
          ) : (
            <GooglePhoto
              key={photo.thumb}
              src={photo.thumb}
              size={1600}
              alt={photo.label ?? `Photo from ${review.name}`}
              className="h-full w-full object-contain"
            />
          )}
          {count > 1 && (
            <>
              <button
                type="button"
                onClick={() => go(-1)}
                aria-label="Previous"
                className="absolute left-3 flex h-10 w-10 items-center justify-center rounded-full bg-ink/70 text-ivory hover:bg-ink"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => go(1)}
                aria-label="Next"
                className="absolute right-3 flex h-10 w-10 items-center justify-center rounded-full bg-ink/70 text-ivory hover:bg-ink"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </>
          )}
        </div>
        <div className="flex items-center justify-between gap-4 px-5 py-4 text-sm">
          <span className="min-w-0 truncate">
            {review.name}
            {photo.label && <span className="text-ivory/60"> - {photo.label}</span>}
          </span>
          {count > 1 && (
            <span className="shrink-0 text-ivory/60">
              {index + 1} / {count}
            </span>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// Five stars, the gold part as wide as the rating (4.6 fills 92%).
function Stars({ rating, className, starClassName }: { rating: number; className?: string; starClassName?: string }) {
  const value = Math.max(0, Math.min(5, rating));
  const row = (tone: string) => (
    <span className={cn("flex", tone)}>
      {[0, 1, 2, 3, 4].map((i) => (
        <Star key={i} className={cn("shrink-0 fill-current", starClassName)} strokeWidth={0} />
      ))}
    </span>
  );
  return (
    <span
      role="img"
      aria-label={`Rated ${Number.isInteger(value) ? value : value.toFixed(1)} out of 5`}
      // w-fit: in a card (a flex column) it would stretch to the card's
      // width, and the gold part's % would be of that width, not the stars'.
      className={cn("relative inline-flex w-fit", className)}
    >
      {row("text-foreground/15")}
      <span className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${(value / 5) * 100}%` }}>
        {row("text-gold")}
      </span>
    </span>
  );
}

function Avatar({ name, photo }: { name: string; photo: string | null }) {
  const [broken, setBroken] = useState(false);
  if (photo && !broken) {
    return (
      <img
        src={photo}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
        className="h-11 w-11 shrink-0 rounded-full bg-muted object-cover"
      />
    );
  }
  return (
    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-maroon-deep font-serif text-lg text-ivory">
      {(Array.from(name.trim())[0] ?? "G").toUpperCase()}
    </span>
  );
}

// Google's photo links (googleusercontent.com) take the size after "=":
// ask for the size shown. Other links are used as they are.
function googlePhotoUrl(url: string, px: number): string {
  try {
    const u = new URL(url);
    if (!u.hostname.endsWith("googleusercontent.com") || u.search) return url;
  } catch {
    return url;
  }
  const eq = url.lastIndexOf("=");
  return `${eq > url.lastIndexOf("/") ? url.slice(0, eq) : url}=s${px}`;
}

// A Google photo at the size asked for, or the link as Google gave it if
// that size can't be had.
function GooglePhoto({ src, size, ...props }: { src: string; size: number } & ImgHTMLAttributes<HTMLImageElement>) {
  const [plain, setPlain] = useState(false);
  return (
    <img
      {...props}
      src={plain ? src : googlePhotoUrl(src, size)}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setPlain(true)}
    />
  );
}

function whenWritten(at: string): string {
  const date = new Date(at);
  return Number.isNaN(date.getTime()) ? "" : formatDistanceToNowStrict(date, { addSuffix: true });
}
