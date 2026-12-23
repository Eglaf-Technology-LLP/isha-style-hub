import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { mapDbVariant, Product, ProductVariant } from "@/hooks/useProducts";
import { newSeed, seededRank } from "@/lib/shuffleArray";

// Storefront data: what shoppers can see (live, approved products from
// approved boutiques). The database filters, sorts and counts, and sends only
// what is on screen: a page of cards, the home page rows, the counts behind
// the menus (supabase/migrations/20261129100000_storefront_server_side.sql).
// Until 29 Nov 2026 every shop page downloaded the whole catalogue (704
// pieces, 3.4 MB) and did that work in the browser. Shared through
// react-query's cache.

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
  // The phone banner (about 1080 x 720): the boutique card shows it.
  mobile_banner_url?: string | null;
  is_verified: boolean;
  is_founding: boolean;
  is_trusted: boolean;
}

// A product card: what storefront_cards() sends - the product's card fields,
// its variants and its boutique's name. The product page loads its own
// piece in full.
export type StoreProduct = Pick<
  Product,
  | "id"
  | "category_id"
  | "vendor_id"
  | "name"
  | "description"
  | "price"
  | "compare_at_price"
  | "sku"
  | "stock_quantity"
  | "is_active"
  | "approval_status"
  | "images"
  | "variants"
  | "made_to_order"
  | "sold_out_action"
  | "video_url"
  | "video_status"
  | "video_is_primary"
  | "video_position"
  | "created_at"
> & {
  vendor?: { name: string; slug?: string | null } | null;
};

type RawCard = Omit<StoreProduct, "variants" | "images" | "price" | "compare_at_price"> & {
  price: number | string;
  compare_at_price: number | string | null;
  images: string[] | null;
  product_variants: Parameters<typeof mapDbVariant>[0][] | null;
};

export function toStoreProducts(json: unknown): StoreProduct[] {
  return ((json as RawCard[] | null) ?? []).map(({ product_variants, ...p }) => ({
    ...p,
    price: Number(p.price),
    compare_at_price: p.compare_at_price == null ? null : Number(p.compare_at_price),
    images: p.images ?? [],
    variants: (product_variants ?? []).map(mapDbVariant),
  }));
}

export const STOREFRONT_STALE = 5 * 60 * 1000;
const STALE = STOREFRONT_STALE;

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

export function useStoreBoutiques() {
  return useQuery({
    queryKey: ["storefront", "boutiques"],
    staleTime: STALE,
    queryFn: async (): Promise<StoreBoutique[]> => {
      const columns = "id, name, slug, boutique_code, description, logo_url, banner_url, is_verified, is_founding, is_trusted";
      const fetchBoutiques = (cols: string) => supabase.from("vendors").select(cols).eq("status", "approved").order("name");
      let { data, error } = await fetchBoutiques(`${columns}, mobile_banner_url`);
      // A database without migration 20261130120000 has no phone banner
      // column (42703): load the boutiques without it rather than not at all.
      if (error?.code === "42703") ({ data, error } = await fetchBoutiques(columns));
      if (error) throw error;
      return (data || []) as unknown as StoreBoutique[];
    },
  });
}

// ---------- what is live: counts and covers (a few KB) ----------

export interface LiveCount {
  pieces: number;
  // The newest piece's first photo - a stand-in until an admin uploads an
  // image for the category / a boutique adds a banner.
  cover: string | null;
}

export interface StoreSummary {
  total: number;
  hasSale: boolean;
  categories: Map<string, LiveCount>;
  boutiques: Map<string, LiveCount & { categories: string[] }>;
  // AllBoutiqs' Google rating, for the product page badge (migration
  // 20261219100000); null until the first sync, and before that migration.
  googleRating: GoogleRating | null;
}

export function useStoreSummary() {
  return useQuery({
    queryKey: ["storefront", "summary"],
    staleTime: STALE,
    queryFn: async (): Promise<StoreSummary> => {
      const { data, error } = await supabase.rpc("storefront_summary");
      if (error) throw error;
      const s = data as unknown as {
        total: number;
        has_sale: boolean;
        categories: { id: string; pieces: number; cover: string | null }[];
        boutiques: { id: string; pieces: number; cover: string | null; categories: string[] }[];
        google_rating?: unknown;
      };
      return {
        total: Number(s.total) || 0,
        hasSale: !!s.has_sale,
        categories: new Map(s.categories.map((c) => [c.id, { pieces: Number(c.pieces), cover: c.cover }])),
        boutiques: new Map(
          s.boutiques.map((b) => [b.id, { pieces: Number(b.pieces), cover: b.cover, categories: b.categories ?? [] }]),
        ),
        googleRating: toGoogleRating(s.google_rating),
      };
    },
  });
}

// A category tile's picture: its own image, else the newest piece's photo.
export function categoryCover(category: Pick<StoreCategory, "id" | "image_url">, summary: StoreSummary | undefined): string | null {
  return category.image_url || summary?.categories.get(category.id)?.cover || null;
}

// Categories for the top menu and footer: the ones the admin put in the
// header (Admin > Categories, client 2026-11-13) - the rest are in the
// listing page's filter - and only ones with at least one live product, as
// an empty category makes the shop look closed (Developer Corrections Part
// 8, 11). Nothing until both lists have loaded.
export const HEADER_CATEGORY_LIMIT = 8;
export function useMenuCategories() {
  const categories = useStoreCategories();
  const summary = useStoreSummary();
  const ready = categories.isSuccess && summary.isSuccess;
  const live = summary.data?.categories;
  return {
    data: ready ? (categories.data ?? []).filter((c) => c.show_in_header !== false && !!live?.has(c.id)) : [],
    ready,
  };
}

export interface LiveBoutique {
  boutique: StoreBoutique;
  pieces: number;
  cover: string | null;
}

// Boutiques shown to shoppers (Boutiques page, home page): only ones with at
// least one live product - a "0 pieces" boutique makes the shop look empty
// (client, 24 Nov 2026). The cover is a product photo for boutiques without
// a banner. Nothing until both lists have loaded. Admins still see every
// boutique in the admin panel.
// Order: a new random order on every visit, so no boutique is always first
// (client, 30 Nov 2026; it was most pieces first). It is shuffled in the
// browser - no extra download - and stays put while the page is open.
export function useLiveBoutiques() {
  const boutiques = useStoreBoutiques();
  const summary = useStoreSummary();
  const ready = boutiques.isSuccess && summary.isSuccess;
  // One seed per visit (each time the page opens).
  const [seed] = useState(newSeed);
  const data = useMemo((): LiveBoutique[] => {
    if (!ready) return [];
    const live = summary.data!.boutiques;
    return (boutiques.data ?? [])
      .filter((b) => (live.get(b.id)?.pieces ?? 0) > 0)
      .map((b) => ({ boutique: b, pieces: live.get(b.id)!.pieces, cover: live.get(b.id)!.cover }))
      .sort((a, b) => seededRank(seed, a.boutique.id) - seededRank(seed, b.boutique.id));
  }, [ready, boutiques.data, summary.data, seed]);
  return { data, ready, isLoading: boutiques.isLoading || summary.isLoading };
}

// ---------- product rows ----------

export interface StoreHome {
  newest: StoreProduct[];
  handpicked: StoreProduct[];
  sale: StoreProduct[];
  saleTotal: number;
  reels: StoreProduct[];
  // One random piece's photo per category id (the occasion tiles).
  covers: Map<string, string>;
  // Another random photo per category id, for "Shop by category" (migration
  // 20261130130000; empty before it, when the arches use `covers`).
  archCovers: Map<string, string>;
  // AllBoutiqs' Google reviews (migration 20261218100000); null until the
  // first sync from Google, and before that migration.
  googleReviews: GoogleReviews | null;
}

export interface GoogleReviewPhoto {
  thumb: string;
  video: string | null;
  label: string | null;
}

export interface GoogleReview {
  id: string;
  name: string;
  photo: string | null;
  rating: number;
  text: string;
  photos: GoogleReviewPhoto[];
  at: string;
}

// AllBoutiqs' rating on Google: the average over all its Google reviews
// (any rating), their number, and the Google Maps listing.
export interface GoogleRating {
  rating: number;
  total: number;
  mapsUrl: string | null;
}

function toGoogleRating(raw: unknown): GoogleRating | null {
  if (!raw || typeof raw !== "object") return null;
  const g = raw as Record<string, unknown>;
  const rating = Number(g.rating) || 0;
  const total = Number(g.total) || 0;
  if (rating <= 0 || total <= 0) return null;
  return { rating, total, mapsUrl: typeof g.maps_url === "string" && g.maps_url ? g.maps_url : null };
}

export interface GoogleReviews extends GoogleRating {
  writeUrl: string | null;
  // The newest reviews of any rating, up to 12.
  reviews: GoogleReview[];
}

function toGoogleReviews(raw: unknown): GoogleReviews | null {
  if (!raw || typeof raw !== "object") return null;
  const g = raw as Record<string, unknown>;
  const total = Number(g.total) || 0;
  const rating = Number(g.rating) || 0;
  if (total <= 0 || rating <= 0) return null;
  const str = (v: unknown) => (typeof v === "string" && v ? v : null);
  const reviews = (Array.isArray(g.reviews) ? g.reviews : []).map((r: Record<string, unknown>) => ({
    id: String(r.id),
    name: str(r.name) ?? "A Google user",
    photo: str(r.photo),
    rating: Number(r.rating) || 0,
    text: str(r.text) ?? "",
    photos: (Array.isArray(r.photos) ? r.photos : [])
      .filter((p: Record<string, unknown>) => str(p?.thumb))
      .map((p: Record<string, unknown>) => ({ thumb: String(p.thumb), video: str(p.video), label: str(p.label) })),
    at: String(r.at),
  }));
  return { rating, total, mapsUrl: str(g.maps_url), writeUrl: str(g.write_url), reviews };
}

// The home page rows in one call (storefront_home: New arrivals, a random
// Handpicked mix, On sale, up to 10 random video reels). Fetched once per
// page load: the random rows get new pieces on a refresh, not each time the
// customer comes back to the home page (client, 30 Nov 2026) - and coming
// back costs no call. Use useVisitOrder for a new order on each visit.
export function useStoreHome() {
  return useQuery({
    queryKey: ["storefront", "home"],
    staleTime: Infinity,
    gcTime: Infinity,
    queryFn: async (): Promise<StoreHome> => {
      const { data, error } = await supabase.rpc("storefront_home");
      if (error) throw error;
      const h = data as unknown as Record<"newest" | "handpicked" | "sale" | "reels", unknown> & {
        sale_total: number;
        covers?: Record<string, string>;
        arch_covers?: Record<string, string>;
        google_reviews?: unknown;
      };
      return {
        newest: toStoreProducts(h.newest),
        handpicked: toStoreProducts(h.handpicked),
        sale: toStoreProducts(h.sale),
        saleTotal: Number(h.sale_total) || 0,
        reels: toStoreProducts(h.reels),
        covers: new Map(Object.entries(h.covers ?? {})),
        archCovers: new Map(Object.entries(h.arch_covers ?? {})),
        googleReviews: toGoogleReviews(h.google_reviews),
      };
    },
  });
}

// The same pieces in a new order each time the page opens (a visit), and
// that order kept while it is open. Done in the browser: no call.
export function useVisitOrder<T extends { id: string }>(items: T[]): T[] {
  const [seed] = useState(newSeed);
  return useMemo(() => [...items].sort((a, b) => seededRank(seed, a.id) - seededRank(seed, b.id)), [items, seed]);
}

// The 12 newest pieces (e.g. under an empty wishlist).
export function useNewArrivals({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: ["storefront", "new-arrivals"],
    enabled,
    staleTime: STALE,
    queryFn: async (): Promise<StoreProduct[]> => {
      const { data, error } = await supabase.rpc("storefront_listing", { p_sort: "newest", p_limit: 12, p_with_facets: false });
      if (error) throw error;
      return toStoreProducts((data as unknown as { items: unknown }).items);
    },
  });
}

// Product page rows: "More from <boutique>" and "You may also like".
export function useRelatedProducts(productId: string | undefined) {
  return useQuery({
    queryKey: ["storefront", "related", productId],
    enabled: !!productId,
    staleTime: STALE,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("storefront_related", { p_product: productId! });
      if (error) throw error;
      const r = data as unknown as { from_boutique: unknown; similar: unknown };
      return { fromBoutique: toStoreProducts(r.from_boutique), similar: toStoreProducts(r.similar) };
    },
  });
}

// Live pieces by id, in the order given; ones no longer on sale are left
// out (wishlist, recently viewed).
export function useStoreCards(ids: string[]) {
  const key = ids.join(",");
  return useQuery({
    queryKey: ["storefront", "cards", key],
    enabled: ids.length > 0,
    staleTime: STALE,
    queryFn: async (): Promise<StoreProduct[]> => {
      const { data, error } = await supabase.rpc("storefront_cards", { p_ids: ids });
      if (error) throw error;
      return toStoreProducts(data);
    },
  });
}

// ---------- product helpers shared by cards, filters and pages ----------

export const sizeOf = (v: ProductVariant) => v.options?.size || v.options?.Size || null;
export const colorOf = (v: ProductVariant) => v.options?.color || v.options?.Color || null;

// The variant a product page opens on: the first one in stock, else the
// first. Variants come in the order they were added: storefront_cards and
// the product page both sort them by created_at, then id.
export function openingVariant<V extends ProductVariant>(variants: V[]): V | null {
  return variants.find((v) => (v.stock ?? 0) > 0) ?? variants[0] ?? null;
}

// The price the product page shows when it opens (the first variant with the
// opening variant's size and colour, else the product's own price), so a
// card, search result or reel shows the same price outside as the page
// inside (client, 22 Dec 2026: Rs 525 on the card, Rs 11,722.12 on the page).
export function openingPrice(p: Pick<Product, "price" | "variants">): number {
  const variants = Array.isArray(p.variants) ? p.variants : [];
  const pick = openingVariant(variants);
  const size = pick ? sizeOf(pick) : null;
  const color = pick ? colorOf(pick) : null;
  const shown =
    size || color
      ? variants.find((v) => (!size || sizeOf(v) === size) && (!color || colorOf(v) === color))
      : undefined;
  return shown?.price || p.price;
}

export function productSizes(p: Pick<Product, "variants">): string[] {
  return [...new Set((p.variants || []).map(sizeOf).filter((s): s is string => !!s))];
}

export function productColors(p: Pick<Product, "variants">): string[] {
  return [...new Set((p.variants || []).map(colorOf).filter((c): c is string => !!c))];
}

// "New" badge: listed in the last 7 days; it drops off after a week
// (client, 2026-11-13 - it was 30 days).
export const NEW_BADGE_DAYS = 7;
export function isNewArrival(p: Pick<Product, "created_at">, days = NEW_BADGE_DAYS): boolean {
  return Date.now() - new Date(p.created_at).getTime() < days * 86_400_000;
}

// Kept in step with _storefront_live() in the database, which filters and
// sorts by the same rules.
export function inStock(p: Pick<Product, "variants" | "stock_quantity">): boolean {
  if (p.variants?.length) return p.variants.some((v) => (v.stock ?? 0) > 0);
  return (p.stock_quantity ?? 0) > 0;
}

// Can be ordered now: in stock, or made to order (a Made to Order listing,
// or sold-out sizes the boutique makes to order).
export function canBeOrdered(p: Pick<Product, "variants" | "stock_quantity" | "made_to_order" | "sold_out_action">): boolean {
  return inStock(p) || !!p.made_to_order || p.sold_out_action === "made_to_order";
}
