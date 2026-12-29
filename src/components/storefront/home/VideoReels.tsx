import { Link } from "react-router-dom";
import { openingPrice, useStoreHome, useVisitOrder } from "@/hooks/useStorefront";
import { SectionHeading } from "../SectionHeading";
import { Rail } from "../Rail";
import { formatINR } from "@/lib/format";
import { PreviewVideo } from "../PreviewVideo";

// "Watch & shop": product videos as vertical reels - up to 10, a random pick
// of the approved ones made by the database (client, 24 Nov 2026;
// storefront_home): new videos on every refresh, the same ones in a new
// order each time the customer comes back to the home page (30 Nov 2026).
// Hidden until products have approved videos. Only the reels mostly on
// screen play, at most 2 at once on a phone (PreviewVideo); the others show
// their photo and download nothing (client, 29 Dec 2026: all ten played at
// once and the home page hung on phones).
export function VideoReels() {
  const { data: home } = useStoreHome();
  const withVideo = useVisitOrder(home?.reels ?? []);
  if (withVideo.length === 0) return null;

  return (
    <section className="bg-ink py-16 text-ivory md:py-24">
      <div className="store-container grid gap-10 lg:grid-cols-[minmax(0,320px)_1fr] lg:items-center lg:gap-14">
        <div>
          <SectionHeading eyebrow="Watch & shop" title="See it" accent="in motion" tone="dark" className="mb-0 md:mb-0" />
          <p className="mt-5 max-w-xs text-[15px] leading-relaxed text-ivory/70">
            Watch the drape, the fall and the shine before you buy - every video is from the boutique itself.
          </p>
          <Link
            to="/category/all"
            className="mt-8 hidden h-12 items-center border border-ivory/50 px-8 text-[11px] font-medium uppercase tracking-[0.22em] transition-colors hover:bg-ivory hover:text-ink lg:inline-flex"
          >
            Shop all
          </Link>
        </div>
        <Rail itemClassName="basis-[62%] sm:basis-[38%] lg:basis-[31%] xl:basis-[24%]">
          {withVideo.map((p) => (
            <Link key={p.id} to={`/product/${p.id}`} className="group block">
              <div className="relative aspect-[9/16] overflow-hidden bg-maroon-deep">
                <PreviewVideo src={p.video_url!} poster={p.images[0]} label={p.name} threshold={0.7} />
                <div className="absolute inset-0 bg-gradient-to-t from-ink/80 via-transparent to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-4">
                  <p className="eyebrow text-ivory/70">{p.vendor?.name}</p>
                  <p className="mt-1 line-clamp-1 font-serif text-lg">{p.name}</p>
                  <div className="mt-2 flex items-center justify-between">
                    <span className="text-sm">{formatINR(openingPrice(p))}</span>
                    <span className="text-[11px] uppercase tracking-[0.2em] text-gold">Shop now</span>
                  </div>
                </div>
              </div>
            </Link>
          ))}
        </Rail>
      </div>
    </section>
  );
}
