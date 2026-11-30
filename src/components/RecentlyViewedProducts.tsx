import { Link } from "react-router-dom";
import { useRecentlyViewed } from "@/hooks/useRecentlyViewed";
import { useStoreCards } from "@/hooks/useStorefront";
import { SectionHeading } from "@/components/storefront/SectionHeading";
import { SmartImage } from "@/components/storefront/SmartImage";
import { BrandPlaceholder } from "@/components/storefront/BrandPlaceholder";
import { Rail } from "@/components/storefront/Rail";
import { formatINR } from "@/lib/format";

// "Recently viewed" row - only shown once the shopper has looked at something.
export function RecentlyViewedProducts({ excludeProductId }: { excludeProductId?: string } = {}) {
  const { recentlyViewed, loading, clearRecentlyViewed } = useRecentlyViewed();
  // Name, price and photo come from the database today (storefront_cards),
  // not from what a guest's browser saved when they looked: a saved photo
  // can be one that has since moved or been deleted (a 400 for a pre-R2
  // Supabase url, 29 Nov 2026). Pieces no longer on sale are left out.
  const ids = [...new Set(recentlyViewed.map((i) => i.product_id))];
  const { data: cards, isLoading: cardsLoading } = useStoreCards(ids);
  const byId = new Map((cards ?? []).map((p) => [p.id, p]));
  const items = recentlyViewed
    .filter((i) => i.product_id !== excludeProductId)
    .map((i) => ({ ...i, product: byId.get(i.product_id) }))
    .filter((i) => !!i.product)
    .slice(0, 10);
  if (loading || cardsLoading || items.length === 0) return null;

  return (
    <section className="py-14 md:py-20">
      <div className="store-container">
        <Rail
          header={
            <div className="flex items-end gap-6">
              <SectionHeading eyebrow="For you" title="Recently" accent="viewed" className="mb-0 md:mb-0" />
              <button
                type="button"
                onClick={clearRecentlyViewed}
                className="mb-1 text-xs uppercase tracking-[0.18em] text-muted-foreground hover:text-foreground"
              >
                Clear
              </button>
            </div>
          }
          itemClassName="basis-[36%] sm:basis-[24%] lg:basis-[15.5%]"
        >
          {items.map((item) => (
            <Link key={item.id} to={`/product/${item.product_id}`} className="group block">
              <div className="relative aspect-[3/4] overflow-hidden bg-ivory">
                <SmartImage
                  src={item.product?.images?.[0]}
                  alt={item.product?.name || "Product"}
                  width={320}
                  className="absolute inset-0 h-full w-full object-contain transition-transform duration-700 group-hover:scale-105"
                  fallback={<BrandPlaceholder />}
                />
              </div>
              <p className="mt-2.5 line-clamp-1 text-sm group-hover:text-primary">{item.product?.name || "Product"}</p>
              {item.product?.price != null && <p className="text-sm text-muted-foreground">{formatINR(item.product.price)}</p>}
            </Link>
          ))}
        </Rail>
      </div>
    </section>
  );
}
