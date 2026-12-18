import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { RecentlyViewedProducts } from "@/components/RecentlyViewedProducts";
import { ActiveFlashSales } from "@/components/ActiveFlashSales";
import { HeroCarousel } from "@/components/storefront/home/HeroCarousel";
import { CategoryArches } from "@/components/storefront/home/CategoryArches";
import { OccasionSplit } from "@/components/storefront/home/OccasionSplit";
import { BoutiqueSpotlight } from "@/components/storefront/home/BoutiqueSpotlight";
import { VideoReels } from "@/components/storefront/home/VideoReels";
import { BudgetTiles } from "@/components/storefront/home/BudgetTiles";
import { PromiseBand } from "@/components/storefront/home/PromiseBand";
import { GoogleRatingStrip, GoogleReviews } from "@/components/storefront/home/GoogleReviews";
import { SellBand } from "@/components/storefront/home/SellBand";
import { ProductRail } from "@/components/storefront/ProductRail";
import { useStoreHome, useVisitOrder } from "@/hooks/useStorefront";

export default function Index() {
  // The rows come from the database in one call (storefront_home), not the
  // whole catalogue. "Handpicked" is a random mix (there's no best-seller
  // data to rank by yet): new pieces on every refresh, the same pieces in a
  // new order each time the customer comes back to the home page.
  const { data: home, isLoading } = useStoreHome();
  const newest = home?.newest ?? [];
  const handpicked = useVisitOrder(home?.handpicked ?? []);
  // On sale: a new pick on every refresh, the biggest discount first
  // (storefront_home; client, 30 Nov 2026).
  const onSale = home?.sale ?? [];

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main>
        <HeroCarousel />
        {/* "Rated 4.6 on Google": hidden until there are Google reviews. */}
        <GoogleRatingStrip />
        {/* 2.1.3: the boutique boards are the first section, right under the banner. */}
        <BoutiqueSpotlight />
        <div className="store-container">
          <ActiveFlashSales />
        </div>
        <CategoryArches />
        <ProductRail
          eyebrow="Just landed"
          title="New"
          accent="arrivals"
          action={{ label: "View all", href: "/category/all?sort=newest" }}
          products={newest}
          loading={isLoading}
          className="pb-16 md:pb-24"
        />
        <OccasionSplit />
        <ProductRail
          eyebrow="Curated for you"
          title="Handpicked"
          accent="pieces"
          action={{ label: "Shop all", href: "/category/all" }}
          products={handpicked}
          loading={isLoading}
          className="py-16 md:py-24"
        />
        <VideoReels />
        {(home?.saleTotal ?? 0) >= 4 && (
          <ProductRail
            eyebrow="Limited time"
            title="On"
            accent="sale"
            action={{ label: "Shop the sale", href: "/category/all?sale=1" }}
            products={onSale}
            className="py-16 md:py-24"
          />
        )}
        <BudgetTiles />
        <PromiseBand />
        {/* Google reviews (18 Dec 2026): hidden until the first sync from Google. */}
        <GoogleReviews />
        <RecentlyViewedProducts />
        <SellBand />
      </main>
      <Footer />
    </div>
  );
}
