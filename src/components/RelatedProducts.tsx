import { ProductRail } from "@/components/storefront/ProductRail";
import { useRelatedProducts } from "@/hooks/useStorefront";

interface RelatedProductsProps {
  currentProductId: string;
  categorySlug?: string | null;
  vendor?: { id: string; name: string; slug: string } | null;
}

// Product page rows: "More from <boutique>" and "You may also like" (same
// category, topped up with the newest pieces), picked by the database
// (storefront_related) - 24 cards, not the whole catalogue.
export function RelatedProducts({ currentProductId, categorySlug, vendor }: RelatedProductsProps) {
  const { data, isLoading } = useRelatedProducts(currentProductId);
  const fromBoutique = vendor ? (data?.fromBoutique ?? []) : [];
  const similar = data?.similar ?? [];

  return (
    <>
      {vendor && fromBoutique.length > 0 && (
        <ProductRail
          eyebrow="From the same boutique"
          title="More from"
          accent={vendor.name}
          action={{ label: "Visit boutique", href: `/store/${vendor.slug}` }}
          products={fromBoutique}
          className="py-14 md:py-20"
        />
      )}
      <ProductRail
        eyebrow="Curated for you"
        title="You may"
        accent="also like"
        action={{ label: "View all", href: categorySlug ? `/category/${categorySlug}` : "/category/all" }}
        products={similar}
        loading={isLoading}
        className="border-t border-border py-14 md:py-20"
      />
    </>
  );
}
