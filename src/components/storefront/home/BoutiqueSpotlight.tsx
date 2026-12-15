import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BadgeCheck } from "lucide-react";
import { StoreBoutique, useLiveBoutiques } from "@/hooks/useStorefront";
import { SectionHeading } from "../SectionHeading";
import { SmartImage } from "../SmartImage";
import { BrandPlaceholder } from "../BrandPlaceholder";
import { Rail } from "../Rail";

// The card's picture (client, 10 Dec 2026): the boutique's phone banner
// (about 1080 x 720), from its full-size copy so it is sharp on laptops too;
// without one, the newest product photo as before. The wide desktop banner
// (about 2400 x 600) is never used here: the portrait card crops it badly.
function cardPicture(boutique: StoreBoutique, cover: string | null): { src: string | null; width: number } {
  if (boutique.mobile_banner_url) return { src: boutique.mobile_banner_url, width: 1080 };
  return { src: cover, width: 700 };
}

export function BoutiqueCard({ boutique, pieces, cover }: { boutique: StoreBoutique; pieces: number; cover: string | null }) {
  const picture = cardPicture(boutique, cover);
  return (
    <Link to={`/store/${boutique.slug}`} className="group block">
      <div className="relative aspect-[4/5] overflow-hidden bg-maroon-deep">
        <SmartImage
          src={picture.src}
          alt={boutique.name}
          width={picture.width}
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-[1200ms] group-hover:scale-105"
          fallback={<BrandPlaceholder tone="dark" label={boutique.name} />}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-ink/80 via-ink/10 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 p-5 text-ivory md:p-6">
          <div className="mb-4 flex h-14 w-14 items-center justify-center overflow-hidden rounded-full border border-ivory/40 bg-ivory">
            {boutique.logo_url ? (
              <img src={boutique.logo_url} alt="" className="h-full w-full object-cover" />
            ) : (
              <span className="font-serif text-2xl text-primary">{boutique.name.charAt(0).toUpperCase()}</span>
            )}
          </div>
          {/* Name in big text, the boutique code small just below it. */}
          <p className="flex items-center gap-2 font-serif text-3xl leading-tight md:text-[2rem]">
            {boutique.name}
            {boutique.is_verified && <BadgeCheck className="h-5 w-5 shrink-0 text-gold" aria-label="Verified boutique" />}
          </p>
          {boutique.boutique_code && <p className="mt-1 text-xs tracking-[0.18em] text-ivory/80">{boutique.boutique_code}</p>}
          <div className="mt-2 flex items-center justify-between text-xs uppercase tracking-[0.18em] text-ivory/75">
            <span>
              {pieces} {pieces === 1 ? "piece" : "pieces"}
              {boutique.is_founding && " · Founding boutique"}
            </span>
            <span className="flex items-center gap-1.5 text-ivory group-hover:text-gold">
              Explore <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
            </span>
          </div>
        </div>
      </div>
    </Link>
  );
}

// At most this many boutiques on the home page; "All boutiques" has the rest
// (client, 30 Nov 2026). They come in a random order on every visit, so
// each visit shows a different 20 once there are more.
const HOME_BOUTIQUES = 20;

// Laptop and wider (md, 768px up). Read at once, so phones never get the
// laptop-only tile for a moment.
const WIDE = "(min-width: 768px)";
function useWideScreen() {
  const [wide, setWide] = useState(() => typeof window !== "undefined" && window.matchMedia(WIDE).matches);
  useEffect(() => {
    const mql = window.matchMedia(WIDE);
    const onChange = () => setWide(mql.matches);
    mql.addEventListener("change", onChange);
    onChange();
    return () => mql.removeEventListener("change", onChange);
  }, []);
  return wide;
}

// "More boutiques" right after the last boutique, to the All boutiques page
// (client, 14 Dec 2026, C5: no such arrow on laptop). Laptop only: phones
// already have the "All boutiques" button (user, 15 Dec 2026).
function MoreBoutiquesTile() {
  return (
    <Link
      to="/boutiques"
      className="group flex h-full min-h-[16rem] flex-col items-center justify-center gap-4 border border-foreground/15 bg-ivory px-4 text-center text-foreground transition hover:border-primary"
    >
      <span className="flex h-14 w-14 items-center justify-center rounded-full border border-foreground/20 transition group-hover:border-primary group-hover:bg-primary group-hover:text-primary-foreground">
        <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-0.5" />
      </span>
      <span className="text-xs font-medium uppercase tracking-[0.2em]">More boutiques</span>
    </Link>
  );
}

// "Meet the boutiques": the marketplace's independent labels, each with its
// banner (or a product photo), logo and live piece count.
export function BoutiqueSpotlight() {
  // Only boutiques with at least one live product.
  const { data: all } = useLiveBoutiques();
  const wide = useWideScreen();
  const live = all.slice(0, HOME_BOUTIQUES);
  if (live.length === 0) return null;

  const heading = (
    <SectionHeading
      eyebrow="Meet the boutiques"
      title="Independent labels,"
      accent="one address"
      subtitle="Every boutique on AllBoutiqs is verified - shop their full collections in one place."
      action={{ label: "All boutiques", href: "/boutiques" }}
      className="mb-0 md:mb-0"
    />
  );
  const cards = live.map((b) => <BoutiqueCard key={b.boutique.id} {...b} />);

  // Two rows that swipe together: the top row has the first half of the
  // boutiques, the bottom row the rest, so each row reads left to right.
  // Under 4 boutiques a single row looks better.
  const twoRows = cards.length >= 4;
  const half = Math.ceil(cards.length / 2);
  const slides = twoRows
    ? Array.from({ length: half }, (_, i) => (
        <div key={i} className="flex flex-col gap-4 md:gap-6">
          {cards[i]}
          {cards[i + half]}
        </div>
      ))
    : cards;

  return (
    <section className="py-16 md:py-24">
      <div className="store-container">
        <Rail
          header={heading}
          itemClassName={
            twoRows
              ? "basis-[78%] sm:basis-[46%] lg:basis-[31.5%] xl:basis-[23.5%]"
              : "basis-[78%] sm:basis-[46%] lg:basis-[31.5%]"
          }
          trailing={wide ? <MoreBoutiquesTile /> : undefined}
          trailingClassName="basis-[22%] lg:basis-[16%] xl:basis-[12.5%]"
        >
          {slides}
        </Rail>
      </div>
    </section>
  );
}
