import {
  keepPreviousData,
  type QueryClient,
  useQuery,
} from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { CONFIG } from '@/config';
import type { HeroSlide } from '@/content/storefront';
import { readHomeParts, saveHomePart } from './homeCache';
import { supabase } from './supabase';

// The shopper catalogue - the same queries and rules as the website's
// src/hooks/useStorefront.ts: live, approved products from approved
// boutiques. Lists come from the database's storefront functions a page at
// a time (below and src/lib/listing.ts); categories and boutiques from the
// CDN snapshot first, the database when it's missing/stale.

export interface ProductVariant {
  id: string;
  name: string;
  price: number;
  stock: number;
  options: Record<string, string>;
  // The colour / size's own SKU (a colour can have its own; the product
  // page shows the chosen one). Not every query loads it.
  sku?: string | null;
  // The variant's first photo - always images[0].
  image_url: string | null;
  // All the variant's photos, in the order the boutique arranged them (every
  // size of a colour shares them).
  images: string[];
}

export interface Product {
  id: string;
  name: string;
  description: string | null;
  price: number;
  compare_at_price: number | null;
  images: string[];
  category_id: string | null;
  vendor_id: string | null;
  created_at: string;
  stock_quantity: number;
  made_to_order?: boolean | null;
  variants: ProductVariant[];
  vendor?: { name: string; slug?: string | null } | null;
  specifications?: { label: string; value: string }[];
  is_returnable?: boolean | null;
  cod_available?: boolean | null;
  sku?: string | null;
  prep_days?: number | null;
  net_quantity?: string | null;
  country_of_origin?: string | null;
  // "When a size sells out" (Ready to Ship) - see soldOutMadeToOrder.ts.
  sold_out_action?: string | null;
  sold_out_extra_amount?: number | null;
  sold_out_extra_pct?: number | null;
  sold_out_extra_days?: number | null;
  // The product video: shoppers see it once approved (lib/productMedia
  // shopperVideo) - "Watch & shop" on Home, the product page, the card's
  // Video tag.
  video_url?: string | null;
  video_status?: string | null;
  video_is_primary?: boolean | null;
  video_position?: number | null;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  image_url: string | null;
  // Admin's choice (Admin > Categories): a link in the menus (the website's
  // header) / a tile on Home. Every category is in the listing filter anyway.
  show_in_header?: boolean;
  show_on_home?: boolean;
}

export interface Boutique {
  id: string;
  name: string;
  slug: string;
  // "AB0001" - shown small under the name (boutique boards, store page).
  boutique_code: string | null;
  description: string | null;
  logo_url: string | null;
  // The wide store banner (about 2400 x 600, computers and tablets).
  banner_url: string | null;
  // The banner for phones and the app (about 1080 x 720, 3:2), set in Store
  // settings; null = use banner_url (website 94474a3).
  mobile_banner_url?: string | null;
  is_verified: boolean;
  is_founding: boolean;
}

// The banner the app shows for a boutique: its phone banner, else the wide one.
export const boutiqueBanner = (b: Boutique) =>
  b.mobile_banner_url || b.banner_url || null;

// A boutique card's picture (boutique boards on Home, All boutiques): the
// phone banner, else a product photo. Never the wide banner: the portrait
// card crops it badly (website a94e33f, client 10 Dec 2026). The store page
// itself still shows boutiqueBanner.
export const boutiqueCardPicture = (b: Boutique, cover: string | null) =>
  b.mobile_banner_url || cover || null;

const STALE = 5 * 60 * 1000;
const PAGE = 1000;

type Row = Record<string, unknown> & {
  product_variants?: Record<string, unknown>[] | null;
};

function toProduct(r: Row): Product {
  return {
    ...(r as unknown as Product),
    price: Number(r.price) || 0,
    compare_at_price:
      r.compare_at_price == null ? null : Number(r.compare_at_price),
    images: (r.images as string[]) || [],
    specifications: (r.specifications as Product['specifications']) || [],
    variants: inAddedOrder(r.product_variants || []).map(v => ({
      id: v.id as string,
      name: v.name as string,
      price: Number(v.price) || 0,
      stock: Number(v.stock) || 0,
      options: (v.options as Record<string, string>) || {},
      sku: (v.sku as string | null) ?? null,
      image_url: (v.image_url as string | null) ?? null,
      images: variantImages({
        image_url: (v.image_url as string | null) ?? null,
        images: (v.images as string[] | null) ?? [],
      }),
    })),
  };
}

// A variant's photos in order - older rows only have image_url (as the
// website's variantImages).
export const variantImages = (
  v: { image_url?: string | null; images?: string[] | null } | null | undefined,
): string[] =>
  (v?.images?.length ? v.images : v?.image_url ? [v.image_url] : []).filter(
    Boolean,
  );

// One fixed variant order everywhere - the order the boutique added them
// (then id). The list and the product page are separate queries and the
// database returns embedded rows in no set order, so without this the
// "first" variant (and its price) could differ between the two.
function inAddedOrder(rows: Record<string, unknown>[]) {
  // The storefront functions send variants already in that order, without
  // created_at.
  if (!rows.some(v => v.created_at)) return rows;
  const at = (v: Record<string, unknown>) => {
    const t = Date.parse(String(v.created_at ?? ''));
    return Number.isFinite(t) ? t : Number.MAX_SAFE_INTEGER;
  };
  return [...rows].sort(
    (a, b) => at(a) - at(b) || String(a.id).localeCompare(String(b.id)),
  );
}

const liveProducts = (select: string) =>
  supabase
    .from('products')
    .select(select)
    .eq('is_active', true)
    .eq('approval_status', 'approved');

const SNAPSHOT_URL = `${CONFIG.supabaseUrl}/storage/v1/object/public/storefront`;
async function readSnapshot<T>(file: string): Promise<T | null> {
  try {
    const res = await fetch(`${SNAPSHOT_URL}/${file}`);
    if (!res.ok) return null;
    const body = await res.json();
    const at = Date.parse(body?.generated_at ?? '');
    return Date.now() - at <= 10 * 60 * 1000 ? (body as T) : null;
  } catch {
    return null;
  }
}

export function useProduct(id: string | undefined) {
  return useQuery({
    queryKey: ['product', id],
    staleTime: STALE,
    enabled: !!id,
    queryFn: async () => {
      // Every variant column, as the website's product page: also the
      // variants' photos (images).
      const { data, error } = await liveProducts(
        '*, product_variants(*), vendor:vendors(name, slug)',
      )
        .eq('id', id!)
        .maybeSingle();
      if (error) throw error;
      return data ? toProduct(data as unknown as Row) : null;
    },
  });
}

export function useCategories() {
  return useQuery({
    queryKey: ['categories'],
    staleTime: STALE,
    queryFn: async (): Promise<Category[]> => {
      const list = await fetchCategories();
      saveHomePart('categories', list);
      return list;
    },
  });
}

async function fetchCategories(): Promise<Category[]> {
  const snap = await readSnapshot<{ categories: Category[] }>('menu.json');
  if (snap) return snap.categories;
  const { data, error } = await supabase
    .from('categories')
    // "*": also works before the header / home page columns exist.
    .select('*')
    .order('name');
  if (error) throw error;
  return ((data || []) as Category[]).map(c => ({
    id: c.id,
    name: c.name,
    slug: c.slug,
    description: c.description,
    image_url: c.image_url,
    show_in_header: c.show_in_header,
    show_on_home: c.show_on_home,
  }));
}

// The categories for the menus (the website's useMenuCategories, used by its
// header, phone menu and footer): the ones the admin put in the header, and
// only those with at least one live product - an empty category makes the
// shop look closed. Nothing until both lists have loaded.
export function useMenuCategories() {
  const categories = useCategories();
  const summary = useStoreSummary();
  const ready = categories.isSuccess && summary.isSuccess;
  const live = summary.data?.categories;
  return {
    data: ready
      ? (categories.data ?? []).filter(
          c => c.show_in_header !== false && !!live?.has(c.id),
        )
      : [],
    ready,
    isLoading: categories.isLoading || summary.isLoading,
  };
}

const toBoutique = (b: Boutique): Boutique => ({
  ...b,
  boutique_code: b.boutique_code ?? null,
  is_verified: !!b.is_verified,
  is_founding: !!b.is_founding,
});

export function useBoutiques() {
  return useQuery({
    queryKey: ['boutiques'],
    staleTime: STALE,
    queryFn: async (): Promise<Boutique[]> => {
      const snap = await readSnapshot<{ boutiques: Boutique[] }>('menu.json');
      if (snap) return snap.boutiques.map(toBoutique);
      const columns =
        'id, name, slug, boutique_code, description, logo_url, banner_url, is_verified, is_founding';
      const fetchBoutiques = (cols: string) =>
        supabase
          .from('vendors')
          .select(cols)
          .eq('status', 'approved')
          .order('name');
      let { data, error } = await fetchBoutiques(
        `${columns}, mobile_banner_url`,
      );
      // A database without migration 20261130120000 has no phone banner
      // column (42703): load the boutiques without it, as the website does.
      if (error?.code === '42703')
        ({ data, error } = await fetchBoutiques(columns));
      if (error) throw error;
      return ((data || []) as unknown as Boutique[]).map(toBoutique);
    },
  });
}

// ---------- the catalogue, served by the database (website 21806a4) ----------
// The app used to download every live product with its variants (711 pieces
// on live, 30 Nov 2026) before a list could show, then filter, sort and
// count them on the phone. Now the database does that work
// (supabase/migrations/20261129100000_storefront_server_side.sql) and sends
// only what is on screen: storefront_summary (counts and covers),
// storefront_listing (src/lib/listing.ts), storefront_home,
// storefront_related and storefront_cards. They apply the shopper rule
// themselves: active, approved, from an approved boutique.

// Product cards from a storefront function (its JSON array).
export const toProducts = (json: unknown): Product[] =>
  Array.isArray(json) ? json.map(r => toProduct(r as Row)) : [];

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
  // AllBoutiqs' Google rating, for the product page badge (website e10ad3c,
  // migration 20261219100000); null until the first sync from Google.
  googleRating: GoogleRating | null;
}

// ---------- AllBoutiqs' Google reviews (website stage, 18-22 Dec 2026) ----------
// Copied from Google every 3 hours by the website's google-reviews-sync
// function; storefront_home brings the 12 newest of any rating and
// storefront_summary the overall rating, so the app makes no extra call.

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

// The average over all of AllBoutiqs' Google reviews, their number and the
// Google Maps listing.
export interface GoogleRating {
  rating: number;
  total: number;
  mapsUrl: string | null;
}

export interface GoogleReviews extends GoogleRating {
  writeUrl: string | null;
  reviews: GoogleReview[];
}

const str = (v: unknown) => (typeof v === 'string' && v ? v : null);

function toGoogleRating(raw: unknown): GoogleRating | null {
  if (!raw || typeof raw !== 'object') return null;
  const g = raw as Record<string, unknown>;
  const rating = Number(g.rating) || 0;
  const total = Number(g.total) || 0;
  if (rating <= 0 || total <= 0) return null;
  return { rating, total, mapsUrl: str(g.maps_url) };
}

function toGoogleReviews(raw: unknown): GoogleReviews | null {
  const base = toGoogleRating(raw);
  if (!base) return null;
  const g = raw as Record<string, unknown>;
  const reviews = (Array.isArray(g.reviews) ? g.reviews : []).map(
    (r: Record<string, unknown>): GoogleReview => ({
      id: String(r.id),
      name: str(r.name) ?? 'A Google user',
      photo: str(r.photo),
      rating: Number(r.rating) || 0,
      text: str(r.text) ?? '',
      photos: (Array.isArray(r.photos) ? r.photos : [])
        .filter((p: Record<string, unknown>) => str(p?.thumb))
        .map((p: Record<string, unknown>) => ({
          thumb: String(p.thumb),
          video: str(p.video),
          label: str(p.label),
        })),
      at: String(r.at),
    }),
  );
  return { ...base, writeUrl: str(g.write_url), reviews };
}

export function useStoreSummary() {
  return useQuery({
    queryKey: ['storefront', 'summary'],
    staleTime: STALE,
    queryFn: async (): Promise<StoreSummary> => {
      const { data, error } = await supabase.rpc('storefront_summary');
      if (error) throw error;
      saveHomePart('summary', data);
      return toStoreSummary(data);
    },
  });
}

function toStoreSummary(data: unknown): StoreSummary {
  const s = data as {
    total: number;
    has_sale: boolean;
    categories: { id: string; pieces: number; cover: string | null }[];
    boutiques: {
      id: string;
      pieces: number;
      cover: string | null;
      categories: string[] | null;
    }[];
    google_rating?: unknown;
  };
  return {
    total: Number(s.total) || 0,
    hasSale: !!s.has_sale,
    categories: new Map(
      (s.categories ?? []).map(c => [
        c.id,
        { pieces: Number(c.pieces), cover: c.cover },
      ]),
    ),
    boutiques: new Map(
      (s.boutiques ?? []).map(b => [
        b.id,
        {
          pieces: Number(b.pieces),
          cover: b.cover,
          categories: b.categories ?? [],
        },
      ]),
    ),
    googleRating: toGoogleRating(s.google_rating),
  };
}

// A category's picture: its own image, else its newest piece's photo.
export const categoryCover = (
  category: Pick<Category, 'id' | 'image_url'>,
  summary: StoreSummary | undefined,
) => category.image_url || summary?.categories.get(category.id)?.cover || null;

export interface LiveBoutique {
  boutique: Boutique;
  pieces: number;
  cover: string | null;
}

// Boutiques shown to shoppers (Boutiques tab, Home): only ones with at least
// one live product - a "0 pieces" boutique makes the shop look empty
// (client, 24 Nov 2026). The cover is a product photo for boutiques without
// a banner. Nothing until both lists have loaded.
// Order: a new random order on every visit, so no boutique is always first
// (client, 30 Nov 2026, website 75576f9; it was most pieces first). Shuffled
// on the phone - no extra call - and kept while the screen is open.
export function useLiveBoutiques() {
  const boutiques = useBoutiques();
  const summary = useStoreSummary();
  const [seed] = useState(newSeed);
  const ready = boutiques.isSuccess && summary.isSuccess;
  const data = useMemo((): LiveBoutique[] => {
    if (!ready) return [];
    const live = summary.data!.boutiques;
    return (boutiques.data ?? [])
      .filter(b => (live.get(b.id)?.pieces ?? 0) > 0)
      .map(b => ({
        boutique: b,
        pieces: live.get(b.id)!.pieces,
        cover: live.get(b.id)!.cover,
      }))
      .sort(
        (x, y) =>
          seededRank(seed, x.boutique.id) - seededRank(seed, y.boutique.id),
      );
  }, [ready, boutiques.data, summary.data, seed]);
  return {
    data,
    ready,
    isLoading: boutiques.isLoading || summary.isLoading,
    isError: boutiques.isError || summary.isError,
    refetch: () => Promise.all([boutiques.refetch(), summary.refetch()]),
    isRefetching: boutiques.isRefetching || summary.isRefetching,
  };
}

export interface StoreHome {
  newest: Product[];
  handpicked: Product[];
  sale: Product[];
  saleTotal: number;
  // Home category circles: a random photo per category (website 5fb9092,
  // 'arch_covers'); empty on a database without migration 20261130130000.
  archCovers: Record<string, string>;
  // "Watch & shop": up to 10 pieces with an approved video, a random pick
  // (website VideoReels).
  reels: Product[];
  // "For every occasion" tiles: a random photo per category ('covers').
  covers: Record<string, string>;
  // "Loved by our customers": AllBoutiqs' Google reviews (migration
  // 20261218110000); null until the first sync from Google.
  googleReviews: GoogleReviews | null;
}

// The home rows in one call: New arrivals (12 newest), a random Handpicked
// mix, On sale (a random pick, biggest discount first - website 266fe19),
// random category photos. Fetched once per app start (and on pull to
// refresh): the random rows get new pieces then, not each time the customer
// comes back to Home (website 266fe19). useVisitOrder gives a new order on
// each visit.
export function useStoreHome() {
  return useQuery({
    queryKey: ['storefront', 'home'],
    staleTime: Infinity,
    gcTime: Infinity,
    queryFn: async (): Promise<StoreHome> => {
      const raw = await fetchStoreHome();
      saveHomePart('home', raw);
      return toStoreHome(raw);
    },
  });
}

async function fetchStoreHome(): Promise<unknown> {
  const { data, error } = await supabase.rpc('storefront_home');
  if (error) throw error;
  return data;
}

function toStoreHome(data: unknown): StoreHome {
  const h = data as Record<
    'newest' | 'handpicked' | 'sale' | 'reels',
    unknown
  > & {
    sale_total: number;
    arch_covers?: Record<string, string> | null;
    covers?: Record<string, string> | null;
    google_reviews?: unknown;
  };
  return {
    newest: toProducts(h.newest),
    handpicked: toProducts(h.handpicked),
    sale: toProducts(h.sale),
    saleTotal: Number(h.sale_total) || 0,
    archCovers: h.arch_covers ?? {},
    reels: toProducts(h.reels).filter(p => !!p.video_url),
    covers: h.covers ?? {},
    googleReviews: toGoogleReviews(h.google_reviews),
  };
}

// ---------- random order (website src/lib/shuffleArray.ts) ----------

// A random-looking but repeatable rank for `key`: the same seed always gives
// the same order. Sort by it to shuffle a list once and keep that order while
// it's on screen, even when the data behind it refreshes.
/* eslint-disable no-bitwise -- a hash (FNV-1a + final mix) */
export function seededRank(seed: string, key: string): number {
  const s = `${seed}:${key}`;
  let h = 2166136261; // FNV-1a
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  // Final mix, so ids that differ only near the end still land far apart.
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}
/* eslint-enable no-bitwise */

export const newSeed = () => Math.random().toString(36).slice(2, 10);

// A new seed each time the app starts (the website's page load), the same
// one while the customer moves around, so "load more" and Back keep the
// order they had (storefront_listing p_seed, src/lib/listing.ts).
export const APP_START_SEED = newSeed();

// The same items in a new order each time the screen opens (a visit), kept
// while it's open. On the phone: no call.
export function useVisitOrder<T extends { id: string }>(items: T[]): T[] {
  const [seed] = useState(newSeed);
  return useMemo(
    () =>
      [...items].sort(
        (a, b) => seededRank(seed, a.id) - seededRank(seed, b.id),
      ),
    [items, seed],
  );
}

// Product page rows: "More from <boutique>" and "You may also like".
export function useRelatedProducts(productId: string | undefined) {
  return useQuery({
    queryKey: ['storefront', 'related', productId],
    enabled: !!productId,
    staleTime: STALE,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('storefront_related', {
        p_product: productId!,
      });
      if (error) throw error;
      const r = data as { from_boutique: unknown; similar: unknown };
      return {
        fromBoutique: toProducts(r.from_boutique),
        similar: toProducts(r.similar),
      };
    },
  });
}

// Live pieces by id, in the order given; ones no longer on sale are left out
// (wishlist). The function takes up to 100 ids a call.
export function useStoreCards(ids: string[]) {
  const key = ids.join(',');
  return useQuery({
    queryKey: ['storefront', 'cards', key],
    enabled: ids.length > 0,
    staleTime: STALE,
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<Product[]> => {
      const out: Product[] = [];
      for (let i = 0; i < ids.length; i += 100) {
        const { data, error } = await supabase.rpc('storefront_cards', {
          p_ids: ids.slice(i, i + 100),
        });
        if (error) throw error;
        out.push(...toProducts(data));
      }
      return out;
    },
  });
}

// ---------- home banner (the website's src/hooks/useHeroSlides.ts) ----------

// Edited under Admin > Home Banner (table hero_slides). Shoppers only ever
// receive live slides - the RLS policy filters on is_active and the
// schedule; the check here covers the clock too.
interface HeroSlideRow {
  id: string;
  is_active: boolean;
  starts_at: string | null;
  ends_at: string | null;
  eyebrow: string | null;
  title: string | null;
  title_accent: string | null;
  subtitle: string | null;
  cta_label: string | null;
  cta_href: string | null;
  secondary_cta_label: string | null;
  secondary_cta_href: string | null;
  image_url: string | null;
  mobile_image_url: string | null;
  video_url: string | null;
  align: string;
  show_overlay: boolean;
}

const clean = (v: string | null | undefined) => {
  const t = v?.trim();
  return t ? t : undefined;
};

function toHeroSlide(row: HeroSlideRow): HeroSlide {
  const ctaHref = clean(row.cta_href);
  const secondaryLabel = clean(row.secondary_cta_label);
  const secondaryHref = clean(row.secondary_cta_href);
  return {
    id: row.id,
    eyebrow: clean(row.eyebrow),
    title: clean(row.title),
    titleAccent: clean(row.title_accent),
    subtitle: clean(row.subtitle),
    cta: ctaHref ? { label: clean(row.cta_label), href: ctaHref } : undefined,
    secondaryCta:
      secondaryLabel && secondaryHref
        ? { label: secondaryLabel, href: secondaryHref }
        : undefined,
    image: clean(row.image_url),
    mobileImage: clean(row.mobile_image_url),
    video: clean(row.video_url),
    align: row.align === 'center' ? 'center' : 'left',
    overlay: row.show_overlay,
  };
}

const isLiveNow = (row: HeroSlideRow, now = Date.now()) =>
  row.is_active &&
  !(row.starts_at && new Date(row.starts_at).getTime() > now) &&
  !(row.ends_at && new Date(row.ends_at).getTime() <= now);

export function useHeroSlides() {
  return useQuery({
    queryKey: ['hero-slides'],
    staleTime: STALE,
    // One retry only: the banner is the first thing on Home, and on a
    // failure the built-in slides should show quickly.
    retry: 1,
    queryFn: async (): Promise<HeroSlide[]> => {
      const { data, error } = await supabase
        .from('hero_slides')
        .select('*')
        .order('position', { ascending: true })
        .order('created_at', { ascending: true });
      if (error) throw error;
      saveHomePart('hero', data ?? []);
      return toHeroSlides(data);
    },
  });
}

// The slides live now (a saved list is checked again when it is used).
const toHeroSlides = (rows: unknown): HeroSlide[] =>
  ((rows ?? []) as HeroSlideRow[]).filter(r => isLiveNow(r)).map(toHeroSlide);

// ---------- Home from the phone (src/lib/homeCache.ts) ----------

// Before the first page is drawn: the parts of Home saved on the phone in
// the last 12 hours go in place, so Home shows at once. The categories,
// counts and banners are checked with the database as usual once Home
// opens (they are 5 minutes "fresh"). The random home rows are not swapped
// under the customer's finger: a new home call is made now and saved for
// the next opening (pull to refresh shows a new one at once).
export async function primeHomeFromPhone(client: QueryClient): Promise<void> {
  const saved = await readHomeParts();
  const put = (key: string[], value: unknown, at: number) =>
    client.setQueryData(key, value, { updatedAt: at });
  try {
    if (saved.summary)
      put(
        ['storefront', 'summary'],
        toStoreSummary(saved.summary.raw),
        saved.summary.at,
      );
    if (saved.categories)
      put(['categories'], saved.categories.raw, saved.categories.at);
    if (saved.hero)
      put(['hero-slides'], toHeroSlides(saved.hero.raw), saved.hero.at);
    if (saved.home) {
      put(['storefront', 'home'], toStoreHome(saved.home.raw), saved.home.at);
      fetchStoreHome()
        .then(raw => saveHomePart('home', raw))
        .catch(() => undefined);
    }
  } catch {
    // A saved part that no longer reads: Home loads it from the database.
  }
}

// ---------- helpers (same rules as the website) ----------

export const sizeOf = (v: ProductVariant) =>
  v.options?.size || v.options?.Size || null;
export const colorOf = (v: ProductVariant) =>
  v.options?.color || v.options?.Color || null;
export const productSizes = (p: Product) => [
  ...new Set(p.variants.map(sizeOf).filter((s): s is string => !!s)),
];
export const productColors = (p: Product) => [
  ...new Set(p.variants.map(colorOf).filter((c): c is string => !!c)),
];
// "New" badge: listed in the last 7 days; it drops off after a week (as on
// the website - it was 30 days).
export const NEW_BADGE_DAYS = 7;
export const isNewArrival = (p: Product, days = NEW_BADGE_DAYS) =>
  Date.now() - new Date(p.created_at).getTime() < days * 86_400_000;
export const inStock = (p: Product) =>
  p.variants.length
    ? p.variants.some(v => v.stock > 0)
    : (p.stock_quantity ?? 0) > 0;
// Can be ordered now: in stock, or made to order (a Made to Order listing,
// or sold-out sizes the boutique makes to order) - the website's
// canBeOrdered.
export const canBeOrdered = (p: Product) =>
  inStock(p) || !!p.made_to_order || p.sold_out_action === 'made_to_order';
// The variant a product opens with on its page - the first in stock, else
// the first. Cards, price filters and sorting use its price too, so the
// price on a card is always the price on the product page.
export const defaultVariant = (p: Product): ProductVariant | null =>
  p.variants.find(v => v.stock > 0) ?? p.variants[0] ?? null;
// A variant's price (the product's own price when it has none).
export const variantPrice = (
  p: Product,
  v: ProductVariant | null | undefined,
) => v?.price || p.price;
// The price a product is shown, filtered and sorted at.
export const displayPrice = (p: Product) => variantPrice(p, defaultVariant(p));
export const onSale = (p: Product) =>
  !!p.compare_at_price && p.compare_at_price > displayPrice(p);

// Approved ratings per product, for the "4.2 ★ | 12" pill on product cards.
export function useRatings() {
  return useQuery({
    queryKey: ['ratings'],
    staleTime: 10 * 60 * 1000,
    queryFn: async () => {
      const map = new Map<string, { avg: number; count: number }>();
      const rows: { product_id: string; rating: number }[] = [];
      for (let from = 0; ; from += PAGE) {
        const { data } = await supabase
          .from('product_reviews')
          .select('product_id, rating')
          .eq('is_approved', true)
          .range(from, from + PAGE - 1);
        rows.push(
          ...((data ?? []) as { product_id: string; rating: number }[]),
        );
        if (!data || data.length < PAGE) break;
      }
      for (const r of rows) {
        const cur = map.get(r.product_id) ?? { avg: 0, count: 0 };
        cur.avg = (cur.avg * cur.count + r.rating) / (cur.count + 1);
        cur.count += 1;
        map.set(r.product_id, cur);
      }
      return map;
    },
  });
}
