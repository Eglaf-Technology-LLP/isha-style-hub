import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { mapDbVariant, Product, ProductSpecification, ProductVariant } from "@/hooks/useProducts";

// Storefront catalogue: what shoppers can see (live, approved products from
// approved boutiques), fetched once and shared by the homepage, listing pages
// and product pages through react-query's cache.

export interface StoreCategory {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  image_url: string | null;
  // Admin's choice (Categories): a header link / a home page tile.
  show_in_header?: boolean;
  show_on_home?: boolean;
}

export interface StoreBoutique {
  id: string;
  name: string;
  slug: string;
  boutique_code: string | null;
  description: string | null;
  logo_url: string | null;
  banner_url: string | null;
  is_verified: boolean;
  is_founding: boolean;
  is_trusted: boolean;
}

export type StoreProduct = Product & {
  vendor?: { name: string; slug?: string | null } | null;
};

const STALE = 5 * 60 * 1000;

// Only what the cards, rails, filters and the cart need. The whole catalogue
// comes down in one go (704 pieces on 29 Nov 2026: 3.4 MB of JSON, and a
// 500 once the database took longer than the 3 s a shopper's query may
// run). Left out: specifications (the product page fetches its own piece in
// full), review and AI fields, and each variant's product_id, timestamps and
// stock alert - about a third of the size. Everything mapDbVariant reads is
// kept.
const STORE_PRODUCT_COLUMNS = [
  "id, category_id, vendor_id, name, description, price, compare_at_price, product_value, compare_at_value",
  "sku, stock_quantity, is_active, approval_status, images, tags, related_product_ids, created_at, updated_at",
  "weight_grams, length_cm, breadth_cm, height_cm, country_of_origin, net_quantity, is_returnable, cod_available",
  "prep_days, made_to_order, sold_out_action, sold_out_extra_amount, sold_out_extra_pct, sold_out_extra_days",
  "customisable, customisation_options, custom_size_price, customisation_pct, customisation_days",
  "video_url, video_is_primary, video_position, video_status",
  "product_variants(id, name, price, product_value, sku, stock, options, image_url, images)",
  "vendor:vendors(name, slug)",
].join(", ");

export function useStoreProducts() {
  return useQuery({
    queryKey: ["storefront", "products"],
    staleTime: STALE,
    queryFn: async (): Promise<StoreProduct[]> => {
      const { data, error } = await supabase
        .from("products")
        .select(STORE_PRODUCT_COLUMNS)
        .eq("is_active", true)
        .eq("approval_status", "approved")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data || []).map((p: any) => ({
        ...p,
        images: (p.images as string[]) || [],
        variants: (p.product_variants || []).map(mapDbVariant),
        // Not fetched for the catalogue (see above).
        specifications: [] as ProductSpecification[],
        rejection_reason: null,
      }));
    },
  });
}

export function useStoreCategories() {
  return useQuery({
    queryKey: ["storefront", "categories"],
    staleTime: STALE,
    queryFn: async (): Promise<StoreCategory[]> => {
      const { data, error } = await supabase
        .from("categories")
        // "*": also works before the header / home page columns exist.
        .select("*")
        .order("name");
      if (error) throw error;
      return data || [];
    },
  });
}

// Categories for the top menu and footer: the ones the admin put in the
// header (Admin > Categories, client 2026-11-13) - the rest are in the
// listing page's filter - and only ones with at least one live product, as
// an empty category makes the shop look closed (Developer Corrections Part
// 8, 11). Nothing until both lists have loaded.
export const HEADER_CATEGORY_LIMIT = 8;
export function useMenuCategories() {
  const categories = useStoreCategories();
  const products = useStoreProducts();
  const ready = categories.isSuccess && products.isSuccess;
  const live = new Set((products.data ?? []).map((p) => p.category_id).filter(Boolean));
  return {
    data: ready ? (categories.data ?? []).filter((c) => c.show_in_header !== false && live.has(c.id)) : [],
    ready,
  };
}

export function useStoreBoutiques() {
  return useQuery({
    queryKey: ["storefront", "boutiques"],
    staleTime: STALE,
    queryFn: async (): Promise<StoreBoutique[]> => {
      const { data, error } = await supabase
        .from("vendors")
        .select("id, name, slug, boutique_code, description, logo_url, banner_url, is_verified, is_founding, is_trusted")
        .eq("status", "approved")
        .order("name");
      if (error) throw error;
      return (data || []) as StoreBoutique[];
    },
  });
}

export interface LiveBoutique {
  boutique: StoreBoutique;
  pieces: number;
  cover: string | null;
}

// Boutiques shown to shoppers (Boutiques page, home page): only ones with at
// least one live product - a "0 pieces" boutique makes the shop look empty
// (client, 24 Nov 2026). Most pieces first; the cover is a product photo for
// boutiques without a banner. Nothing until both lists have loaded. Admins
// still see every boutique in the admin panel.
export function useLiveBoutiques() {
  const boutiques = useStoreBoutiques();
  const products = useStoreProducts();
  const ready = boutiques.isSuccess && products.isSuccess;
  const data = useMemo((): LiveBoutique[] => {
    if (!ready) return [];
    const pieces = new Map<string, number>();
    const covers = new Map<string, string>();
    for (const p of products.data ?? []) {
      if (!p.vendor_id) continue;
      pieces.set(p.vendor_id, (pieces.get(p.vendor_id) ?? 0) + 1);
      if (!covers.has(p.vendor_id) && p.images?.[0]) covers.set(p.vendor_id, p.images[0]);
    }
    return (boutiques.data ?? [])
      .filter((b) => (pieces.get(b.id) ?? 0) > 0)
      .map((b) => ({ boutique: b, pieces: pieces.get(b.id)!, cover: covers.get(b.id) ?? null }))
      .sort((a, b) => b.pieces - a.pieces);
  }, [ready, boutiques.data, products.data]);
  return { data, ready, isLoading: boutiques.isLoading || products.isLoading };
}

// ---------- product helpers shared by cards, filters and pages ----------

export const sizeOf = (v: ProductVariant) => v.options?.size || v.options?.Size || null;
export const colorOf = (v: ProductVariant) => v.options?.color || v.options?.Color || null;

export function productSizes(p: Product): string[] {
  return [...new Set((p.variants || []).map(sizeOf).filter((s): s is string => !!s))];
}

export function productColors(p: Product): string[] {
  return [...new Set((p.variants || []).map(colorOf).filter((c): c is string => !!c))];
}

// "New" badge: listed in the last 7 days; it drops off after a week
// (client, 2026-11-13 - it was 30 days).
export const NEW_BADGE_DAYS = 7;
export function isNewArrival(p: Product, days = NEW_BADGE_DAYS): boolean {
  return Date.now() - new Date(p.created_at).getTime() < days * 86_400_000;
}

export function inStock(p: Product): boolean {
  if (p.variants?.length) return p.variants.some((v) => (v.stock ?? 0) > 0);
  return (p.stock_quantity ?? 0) > 0;
}

// Can be ordered now: in stock, or made to order (a Made to Order listing,
// or sold-out sizes the boutique makes to order).
export function canBeOrdered(p: Product): boolean {
  return inStock(p) || !!p.made_to_order || p.sold_out_action === "made_to_order";
}

// The first photo of any product in a category - a stand-in for a category
// tile until an admin uploads the category's own image.
export function categoryCover(categoryId: string, products: Product[]): string | null {
  return products.find((p) => p.category_id === categoryId && p.images?.[0])?.images[0] ?? null;
}
