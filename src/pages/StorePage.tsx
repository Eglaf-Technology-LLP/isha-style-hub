import { useEffect, useState } from "react";
import { useCustomerShipping } from "@/hooks/useCustomerShipping";
import { returnWindowAdjective, useReturnWindowHours } from "@/hooks/useReturnWindowHours";
import { useParams, Link } from "react-router-dom";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { supabase } from "@/integrations/supabase/client";
import { Loader2, RotateCcw, ShieldCheck, Star, Truck } from "lucide-react";
import { VerifiedBoutiqueBadge } from "@/components/VerifiedBoutiqueBadge";
import { FoundingBoutiqueBadge } from "@/components/FoundingBoutiqueBadge";
import { useStoreBoutiques, useStoreCategories, useStoreSummary } from "@/hooks/useStorefront";
import { ProductListing } from "@/components/storefront/listing/ProductListing";
import { BrandPlaceholder } from "@/components/storefront/BrandPlaceholder";
import { formatINR } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useStaffRole } from "@/hooks/useStaffRole";
import { isStaffProductView } from "@/lib/staffMode";

interface StoreVendor {
  id: string;
  name: string;
  slug: string;
  boutique_code: string;
  description: string | null;
  logo_url: string | null;
  banner_url: string | null;
  // On phones instead of banner_url (StoreBannerFields.tsx).
  mobile_banner_url?: string | null;
  is_trusted: boolean;
  is_verified: boolean;
  is_founding: boolean;
  rating: number | null;
  shipping_flat_rate: number;
  free_shipping_threshold: number | null;
  return_window_days: number;
}

export default function StorePage() {
  const { shippingCharged } = useCustomerShipping();
  const { slug } = useParams<{ slug: string }>();
  const [vendor, setVendor] = useState<StoreVendor | null>(null);
  // One return window for every boutique, set by AllBoutiqs.
  const windowHours = useReturnWindowHours();
  const [loading, setLoading] = useState(true);
  const { data: summary, isSuccess: summaryLoaded } = useStoreSummary();
  const { data: categories = [] } = useStoreCategories();
  const { data: boutiques = [] } = useStoreBoutiques();
  // A boutique ("View my store") or an admin sees the page to look at only:
  // no shop header, footer or shopping buttons (see staffMode.ts).
  const { role, loading: roleLoading } = useStaffRole();
  const viewOnly = isStaffProductView(role);

  useEffect(() => {
    async function load() {
      if (!slug) return;
      setLoading(true);
      try {
        const columns =
          "id, name, slug, boutique_code, description, logo_url, banner_url, is_trusted, is_verified, is_founding, rating, shipping_flat_rate, free_shipping_threshold, return_window_days";
        const fetchVendor = (cols: string) =>
          supabase.from("vendors").select(cols).eq("slug", slug).eq("status", "approved").maybeSingle();
        let { data: v, error } = await fetchVendor(`${columns}, mobile_banner_url`);
        // A database without migration 20261130120000 has no phone banner
        // column (42703): load the store without it rather than not at all.
        if (error?.code === "42703") ({ data: v, error } = await fetchVendor(columns));
        if (error) throw error;
        setVendor((v as unknown as StoreVendor) ?? null);
      } catch (e) {
        console.error("store load error:", e);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [slug]);

  // A boutique with no live product isn't shown to shoppers (client, 24 Nov
  // 2026) - an old link lands here. Admins and the boutique itself ("View my
  // store") still see the page.
  const noLivePieces = !!vendor && !roleLoading && !viewOnly && summaryLoaded && !summary.boutiques.has(vendor.id);

  if (loading) {
    return (
      <div className="min-h-screen bg-background">
        {!viewOnly && <Header />}
        <div className="flex justify-center py-40">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
        {!viewOnly && <Footer />}
      </div>
    );
  }

  if (!vendor || noLivePieces) {
    return (
      <div className="min-h-screen bg-background">
        {!viewOnly && <Header />}
        <div className="store-container py-28 text-center">
          <p className="eyebrow text-gold">Boutique</p>
          <h1 className="mt-3 font-serif text-4xl">{vendor ? "Not open right now" : "Boutique not found"}</h1>
          <p className="mt-3 text-muted-foreground">
            {vendor ? "This boutique has no pieces on sale at the moment." : "This boutique may be inactive or awaiting approval."}
          </p>
          {!viewOnly && (
            <Link
              to="/boutiques"
              className="mt-8 inline-flex h-12 items-center border border-foreground px-8 text-[11px] font-medium uppercase tracking-[0.22em] hover:bg-foreground hover:text-background"
            >
              See all boutiques
            </Link>
          )}
        </div>
        {!viewOnly && <Footer />}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      {!viewOnly && <Header />}
      {viewOnly && (
        <p className="border-b border-border bg-muted/40 px-4 py-2 text-center text-xs text-muted-foreground">
          View only - this is how customers see this store.
        </p>
      )}
      <main>
        {/* Banner. On phones the boutique's phone banner, if it has one, in
            a box of its own 3:2 shape so a 1080 x 720 photo isn't cut;
            otherwise the wide banner, as before. */}
        <section
          className={cn(
            "relative overflow-hidden bg-maroon-deep md:aspect-auto md:h-80",
            vendor.mobile_banner_url ? "aspect-[3/2]" : "h-56",
          )}
        >
          {vendor.banner_url || vendor.mobile_banner_url ? (
            <picture>
              {vendor.mobile_banner_url && <source media="(max-width: 767px)" srcSet={vendor.mobile_banner_url} />}
              <img
                src={vendor.banner_url || vendor.mobile_banner_url!}
                alt={`${vendor.name} banner`}
                className="absolute inset-0 h-full w-full object-cover"
              />
            </picture>
          ) : (
            <BrandPlaceholder tone="dark" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-ink/60 to-transparent" />
        </section>

        <section className="border-b border-border bg-ivory">
          <div className="store-container">
            {/* Only the round logo overlaps the banner; the code line, name,
                badges and description sit fully below it, so nothing is cut
                (client corrections, 15 Nov 2026, 2.12 point 1). */}
            <div className="relative flex flex-col gap-6 pb-10 md:flex-row md:items-start md:gap-8">
              <div className="-mt-14 flex h-28 w-28 shrink-0 items-center justify-center overflow-hidden rounded-full border-4 border-ivory bg-background shadow-md md:-mt-16 md:h-32 md:w-32">
                {vendor.logo_url ? (
                  <img src={vendor.logo_url} alt={`${vendor.name} logo`} className="h-full w-full object-cover" />
                ) : (
                  <span className="font-serif text-5xl text-primary">{vendor.name.charAt(0).toUpperCase()}</span>
                )}
              </div>
              <div className="min-w-0 flex-1 md:pt-6">
                <p className="eyebrow text-gold">Boutique · {vendor.boutique_code}</p>
                <h1 className="mt-2 font-serif text-4xl leading-tight md:text-5xl">{vendor.name}</h1>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {vendor.is_verified && <VerifiedBoutiqueBadge />}
                  {vendor.is_founding && <FoundingBoutiqueBadge />}
                  {vendor.is_trusted && (
                    <span className="inline-flex items-center gap-1 border border-gold/40 px-2 py-0.5 text-[11px] uppercase tracking-[0.15em]">
                      <ShieldCheck className="h-3 w-3 text-gold" /> Trusted Partner
                    </span>
                  )}
                  {!!vendor.rating && (
                    <span className="inline-flex items-center gap-1 text-sm">
                      <Star className="h-3.5 w-3.5 fill-gold text-gold" /> {vendor.rating}
                    </span>
                  )}
                </div>
                {vendor.description && <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-muted-foreground">{vendor.description}</p>}
              </div>
              <div className="grid gap-3 text-sm md:w-80 md:pt-6">
                {/* No "Free shipping on every order" line (2.12 point 2). */}
                {shippingCharged && (
                  <div className="flex items-start gap-3">
                    <Truck className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
                    <span className="text-muted-foreground">
                      {`Shipping ${formatINR(vendor.shipping_flat_rate)}${vendor.free_shipping_threshold ? ` · free above ${formatINR(vendor.free_shipping_threshold)}` : ""}`}
                    </span>
                  </div>
                )}
                <div className="flex items-start gap-3">
                  <RotateCcw className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
                  <span className="text-muted-foreground">
                    {/* No boutique return note (client, 15 Nov 2026): returns
                        are set per product with the Returnable switch. */}
                    {returnWindowAdjective(windowHours)} returns on returnable pieces
                  </span>
                </div>
                <div className="flex items-start gap-3">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
                  <span className="text-muted-foreground">Quality-checked by AllBoutiqs before it ships</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <ProductListing
          scope={{ categoryId: null, vendorId: vendor.id }}
          categories={categories}
          boutiques={boutiques}
          hideBoutiques
          emptyText={`${vendor.name} hasn't listed any pieces yet.`}
          viewOnly={viewOnly}
        />
      </main>
      {!viewOnly && <Footer />}
    </div>
  );
}
