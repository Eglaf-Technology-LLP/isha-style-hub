import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { STOREFRONT_STALE, toStoreProducts, type StoreProduct } from "@/hooks/useStorefront";
import { PAGE_LOAD_SEED } from "@/lib/shuffleArray";

// Listing filters, kept in the URL so a filtered page can be shared/bookmarked:
// ?search= &sort= &min= &max= &cat= &boutique= &size= &color= &availability= &stock=1 &sale=1

export type SortKey = "featured" | "newest" | "price-asc" | "price-desc" | "discount";
export type Availability = "all" | "ready" | "made-to-order";

export interface ListingFilters {
  search: string;
  sort: SortKey;
  min: number | null;
  max: number | null;
  categories: string[];
  boutiques: string[];
  sizes: string[];
  colors: string[];
  availability: Availability;
  inStock: boolean;
  sale: boolean;
}

export const SORT_LABELS: Record<SortKey, string> = {
  featured: "Featured",
  newest: "New arrivals",
  "price-asc": "Price: low to high",
  "price-desc": "Price: high to low",
  discount: "Biggest discount",
};

// Small to big. The same size under two names shares a place.
const SIZE_ORDER = [
  ["XXS"],
  ["XS"],
  ["S"],
  ["M"],
  ["L"],
  ["XL"],
  ["XXL", "2XL"],
  ["3XL", "XXXL"],
  ["4XL"],
  ["5XL"],
  ["6XL"],
  ["FREE SIZE"],
];
const sizePlace = (s: string) => SIZE_ORDER.findIndex((names) => names.includes(s.trim().toUpperCase()));

// A joined size (S-M, L/XL, S to M) goes by its first size, right after that
// size on its own: S, S-M, M, L, L-XL. Sizes we don't know go last.
function sizeRank(size: string): number {
  const place = sizePlace(size);
  if (place !== -1) return place * 100;
  const parts = size.split(/\s*[-–/]\s*|\s+to\s+/i).map(sizePlace);
  if (parts.length !== 2 || parts.includes(-1)) return 9999;
  return parts[0] * 100 + parts[1] + 1;
}

export function sortSizes(sizes: string[]): string[] {
  return [...sizes].sort((a, b) => {
    const byRank = sizeRank(a) - sizeRank(b);
    if (byRank !== 0) return byRank;
    const na = parseFloat(a);
    const nb = parseFloat(b);
    if (!isNaN(na) && !isNaN(nb)) return na - nb;
    return a.localeCompare(b);
  });
}

const list = (v: string | null) => (v ? v.split(",").filter(Boolean) : []);
const num = (v: string | null) => (v && !isNaN(Number(v)) ? Number(v) : null);

function readFilters(params: URLSearchParams): ListingFilters {
  const sort = params.get("sort") as SortKey | null;
  const availability = params.get("availability") as Availability | null;
  return {
    search: params.get("search") ?? params.get("q") ?? "",
    sort: sort && sort in SORT_LABELS ? sort : "featured",
    min: num(params.get("min")),
    max: num(params.get("max")),
    categories: list(params.get("cat")),
    boutiques: list(params.get("boutique")),
    sizes: list(params.get("size")),
    colors: list(params.get("color")),
    availability: availability === "ready" || availability === "made-to-order" ? availability : "all",
    inStock: params.get("stock") === "1",
    sale: params.get("sale") === "1",
  };
}

function writeFilters(f: ListingFilters): URLSearchParams {
  const p = new URLSearchParams();
  if (f.search) p.set("search", f.search);
  if (f.sort !== "featured") p.set("sort", f.sort);
  if (f.min != null) p.set("min", String(f.min));
  if (f.max != null) p.set("max", String(f.max));
  if (f.categories.length) p.set("cat", f.categories.join(","));
  if (f.boutiques.length) p.set("boutique", f.boutiques.join(","));
  if (f.sizes.length) p.set("size", f.sizes.join(","));
  if (f.colors.length) p.set("color", f.colors.join(","));
  if (f.availability !== "all") p.set("availability", f.availability);
  if (f.inStock) p.set("stock", "1");
  if (f.sale) p.set("sale", "1");
  return p;
}

// Pieces per "Load more" (2, 3 and 4 cards a row all come out even).
export const LISTING_PAGE = 24;

// The page a listing belongs to: a category page's own category (always
// included; ticked categories add to it), or a boutique's store page (only
// its pieces). Neither = Shop all / search.
export interface ListingScope {
  categoryId: string | null;
  vendorId: string | null;
}

// Filter counts. Each leaves out its own filter, so it shows what ticking
// that option would give.
export interface ListingFacets {
  categories: Map<string, number>;
  boutiques: Map<string, number>;
  sizes: Map<string, number>;
  colors: Map<string, number>;
  ready: number;
  madeToOrder: number;
  inStock: number;
  sale: number;
  priceMin: number;
  priceMax: number;
}

const NO_FACETS: ListingFacets = {
  categories: new Map(),
  boutiques: new Map(),
  sizes: new Map(),
  colors: new Map(),
  ready: 0,
  madeToOrder: 0,
  inStock: 0,
  sale: 0,
  priceMin: 0,
  priceMax: 0,
};

type RawFacets = Record<"categories" | "boutiques" | "sizes" | "colors", Record<string, number>> &
  Record<"ready" | "made_to_order" | "in_stock" | "sale" | "price_min" | "price_max", number>;

const toMap = (o: Record<string, number> | null | undefined) =>
  new Map(Object.entries(o ?? {}).map(([k, n]) => [k, Number(n)] as [string, number]));

function toFacets(f: RawFacets): ListingFacets {
  return {
    categories: toMap(f.categories),
    boutiques: toMap(f.boutiques),
    sizes: toMap(f.sizes),
    colors: toMap(f.colors),
    ready: Number(f.ready) || 0,
    madeToOrder: Number(f.made_to_order) || 0,
    inStock: Number(f.in_stock) || 0,
    sale: Number(f.sale) || 0,
    priceMin: Number(f.price_min) || 0,
    priceMax: Number(f.price_max) || 0,
  };
}

interface ListingPage {
  total: number;
  items: StoreProduct[];
  facets: ListingFacets | null;
}

// A listing's filters (kept in the URL) and its pieces, fetched from the
// database a page at a time (storefront_listing): the first page brings the
// total and the filter counts, "Load more" the next 24. While new filters
// load, the pieces already shown stay up (dimmed by the page).
export function useListing(scope: ListingScope, enabled = true) {
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => readFilters(params), [params]);

  const setFilters = useCallback(
    (next: Partial<ListingFilters>) => setParams(writeFilters({ ...readFilters(params), ...next }), { replace: true }),
    [params, setParams],
  );
  const toggle = useCallback(
    (key: "categories" | "boutiques" | "sizes" | "colors", value: string) => {
      const cur = readFilters(params)[key];
      setFilters({ [key]: cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value] });
    },
    [params, setFilters],
  );
  const clearAll = useCallback(
    () => setParams(writeFilters({ ...readFilters(new URLSearchParams()), search: filters.search, sort: filters.sort }), { replace: true }),
    [setParams, filters.search, filters.sort],
  );

  const query = useInfiniteQuery({
    queryKey: ["storefront", "listing", scope.categoryId, scope.vendorId, writeFilters(filters).toString()],
    enabled,
    staleTime: STOREFRONT_STALE,
    placeholderData: keepPreviousData,
    initialPageParam: 0,
    queryFn: async ({ pageParam }): Promise<ListingPage> => {
      const { data, error } = await supabase.rpc("storefront_listing", {
        p_scope_category: scope.categoryId ?? undefined,
        p_scope_vendor: scope.vendorId ?? undefined,
        p_search: filters.search,
        p_categories: filters.categories,
        p_boutiques: filters.boutiques,
        p_min: filters.min ?? undefined,
        p_max: filters.max ?? undefined,
        p_sizes: filters.sizes,
        p_colors: filters.colors,
        p_availability: filters.availability,
        p_in_stock: filters.inStock,
        p_sale: filters.sale,
        p_sort: filters.sort,
        p_limit: LISTING_PAGE,
        p_offset: pageParam,
        p_with_facets: pageParam === 0,
        // Featured in a new random order on every refresh, one boutique at a
        // time (no brand in a row), and "Load more" brings the pieces not
        // shown yet. A boutique's own page keeps its fixed order.
        p_seed: filters.sort === "featured" && !scope.vendorId ? PAGE_LOAD_SEED : undefined,
      });
      if (error) throw error;
      const r = data as unknown as { total: number; items: unknown; facets: RawFacets | null };
      return { total: Number(r.total) || 0, items: toStoreProducts(r.items), facets: r.facets ? toFacets(r.facets) : null };
    },
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((n, p) => n + p.items.length, 0);
      return last.items.length > 0 && loaded < pages[0].total ? loaded : undefined;
    },
  });

  const pages = query.data?.pages;
  const results = useMemo(() => {
    // A piece can move between pages when the catalogue changes in between.
    const seen = new Set<string>();
    return (pages ?? []).flatMap((p) => p.items).filter((p) => !seen.has(p.id) && !!seen.add(p.id));
  }, [pages]);
  const total = pages?.[0]?.total ?? 0;
  const facets = pages?.[0]?.facets ?? NO_FACETS;

  const activeCount =
    filters.categories.length +
    filters.boutiques.length +
    filters.sizes.length +
    filters.colors.length +
    (filters.min != null || filters.max != null ? 1 : 0) +
    (filters.availability !== "all" ? 1 : 0) +
    (filters.inStock ? 1 : 0) +
    (filters.sale ? 1 : 0);

  return {
    filters,
    setFilters,
    toggle,
    clearAll,
    results,
    total,
    facets,
    activeCount,
    // First load (nothing to show yet) / new filters loading over the old pieces.
    loading: enabled && query.isPending,
    refreshing: query.isPlaceholderData,
    error: query.isError,
    hasMore: !!query.hasNextPage,
    loadMore: () => void query.fetchNextPage(),
    loadingMore: query.isFetchingNextPage,
  };
}
