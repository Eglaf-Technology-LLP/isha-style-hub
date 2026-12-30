import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
} from '@tanstack/react-query';
import { useMemo } from 'react';
import { APP_START_SEED, Product, toProducts } from './catalog';
import { supabase } from './supabase';

// Listing filters and sorting - the website's useListing.ts
// (allboutiqs.com-Main 21806a4), same rules and the same link parameters:
// ?search= &sort= &min= &max= &cat= &boutique= &size= &color= &availability= &stock=1 &sale=1
// The database filters, sorts and counts (storefront_listing) and sends 24
// pieces at a time; "load more" brings the next 24.

export type SortKey =
  | 'featured'
  | 'newest'
  | 'price-asc'
  | 'price-desc'
  | 'discount';
export type Availability = 'all' | 'ready' | 'made-to-order';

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
  featured: 'Featured',
  newest: 'New arrivals',
  'price-asc': 'Price: low to high',
  'price-desc': 'Price: high to low',
  discount: 'Biggest discount',
};

// The website's budget buckets (src/content/storefront.ts BUDGETS): Home
// "Shop by budget" tiles and the Price filter. New ranges, client 30 Nov
// 2026 (website 92ed264). A no-break space ( ) before each dash, so a
// range that wraps breaks after the dash, never before it.
export const BUDGETS: {
  label: string;
  note: string;
  min?: number;
  max?: number;
}[] = [
  { label: 'Up to ₹5,999', note: 'Everyday finds', max: 5999 },
  {
    label: '₹6,000 – ₹19,999',
    note: 'Festive favourites',
    min: 6000,
    max: 19999,
  },
  {
    label: '₹20,000 – ₹49,999',
    note: 'Occasion wear',
    min: 20000,
    max: 49999,
  },
  { label: '₹50,000 & above', note: 'Luxe & bridal', min: 50000 },
];

export const budgetHref = (b: { min?: number; max?: number }) =>
  `/category/all?${[b.min ? `min=${b.min}` : '', b.max ? `max=${b.max}` : '']
    .filter(Boolean)
    .join('&')}`;

// Small to big. The same size under two names shares a place.
const SIZE_ORDER = [
  ['XXS'],
  ['XS'],
  ['S'],
  ['M'],
  ['L'],
  ['XL'],
  ['XXL', '2XL'],
  ['3XL', 'XXXL'],
  ['4XL'],
  ['5XL'],
  ['6XL'],
  ['FREE SIZE'],
];
const sizePlace = (s: string) =>
  SIZE_ORDER.findIndex(names => names.includes(s.trim().toUpperCase()));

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

const list = (v?: string) => (v ? v.split(',').filter(Boolean) : []);
const num = (v?: string) => (v && !isNaN(Number(v)) ? Number(v) : null);

export function readFilters(
  params: Record<string, string | undefined>,
): ListingFilters {
  const sort = params.sort as SortKey | undefined;
  const availability = params.availability;
  return {
    search: params.search ?? params.q ?? '',
    sort: sort && sort in SORT_LABELS ? sort : 'featured',
    min: num(params.min),
    max: num(params.max),
    categories: list(params.cat),
    boutiques: list(params.boutique),
    sizes: list(params.size),
    colors: list(params.color),
    availability:
      availability === 'ready' || availability === 'made-to-order'
        ? availability
        : 'all',
    inStock: params.stock === '1',
    sale: params.sale === '1',
  };
}

export const emptyFilters = (
  keep: Partial<ListingFilters> = {},
): ListingFilters => ({
  ...readFilters({}),
  ...keep,
});

export const activeFilterCount = (f: ListingFilters) =>
  f.categories.length +
  f.boutiques.length +
  f.sizes.length +
  f.colors.length +
  (f.min != null || f.max != null ? 1 : 0) +
  (f.availability !== 'all' ? 1 : 0) +
  (f.inStock ? 1 : 0) +
  (f.sale ? 1 : 0);

// Pieces per page (2 cards a row come out even).
export const LISTING_PAGE = 24;
const STALE = 5 * 60 * 1000;

// The page a listing belongs to: a category page's own category (always
// included; ticked categories add to it), or a boutique's shop (only its
// pieces, in the counts too). Neither = Shop all / search.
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
  // The cheapest and dearest piece here (the price range's ends).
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

type RawFacets = Record<
  'categories' | 'boutiques' | 'sizes' | 'colors',
  Record<string, number> | null
> &
  Record<
    'ready' | 'made_to_order' | 'in_stock' | 'sale' | 'price_min' | 'price_max',
    number
  >;

const toMap = (o: Record<string, number> | null | undefined) =>
  new Map(
    Object.entries(o ?? {}).map(([k, n]) => [k, Number(n)] as [string, number]),
  );

const toFacets = (f: RawFacets): ListingFacets => ({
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
});

interface ListingPage {
  total: number;
  items: Product[];
  facets: ListingFacets | null;
}

// A database without migration 20261130100000 has no p_seed (PGRST202):
// after the first such answer the app stops sending it.
let seedSupported = true;

// One call to storefront_listing: `limit` pieces from `offset`, the total,
// and the filter counts when asked.
async function fetchListing(
  scope: ListingScope,
  f: ListingFilters,
  limit: number,
  offset: number,
  withFacets: boolean,
): Promise<ListingPage> {
  const args = {
    p_scope_category: scope.categoryId ?? undefined,
    p_scope_vendor: scope.vendorId ?? undefined,
    p_search: f.search.trim(),
    p_categories: f.categories,
    p_boutiques: f.boutiques,
    p_min: f.min ?? undefined,
    p_max: f.max ?? undefined,
    p_sizes: f.sizes,
    p_colors: f.colors,
    p_availability: f.availability,
    p_in_stock: f.inStock,
    p_sale: f.sale,
    p_sort: f.sort,
    p_limit: limit,
    p_offset: offset,
    p_with_facets: withFacets,
  };
  // Featured in a new random order on every app start, one boutique at a
  // time (no brand in a row); "load more" keeps that order (website f4bbe51).
  // A boutique's own shop keeps its fixed order.
  const seed =
    seedSupported && f.sort === 'featured' && !scope.vendorId
      ? APP_START_SEED
      : undefined;
  let { data, error } = await supabase.rpc('storefront_listing', {
    ...args,
    ...(seed ? { p_seed: seed } : {}),
  });
  if (seed && error?.code === 'PGRST202') {
    seedSupported = false;
    ({ data, error } = await supabase.rpc('storefront_listing', args));
  }
  if (error) throw error;
  const r = data as { total: number; items: unknown; facets: RawFacets | null };
  return {
    total: Number(r.total) || 0,
    items: toProducts(r.items),
    facets: r.facets ? toFacets(r.facets) : null,
  };
}

const listingKey = (scope: ListingScope, f: ListingFilters) => [
  scope.categoryId,
  scope.vendorId,
  JSON.stringify(f),
];

// A listing's pieces a page at a time: the first page brings the total and
// the filter counts, loadMore the next 24. While new filters load, the
// pieces already shown stay up.
export function useListingPage(
  scope: ListingScope,
  filters: ListingFilters,
  enabled = true,
) {
  const query = useInfiniteQuery({
    queryKey: ['storefront', 'listing', ...listingKey(scope, filters)],
    enabled,
    staleTime: STALE,
    placeholderData: keepPreviousData,
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      fetchListing(scope, filters, LISTING_PAGE, pageParam, pageParam === 0),
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((n, p) => n + p.items.length, 0);
      return last.items.length > 0 && loaded < pages[0].total
        ? loaded
        : undefined;
    },
  });
  const pages = query.data?.pages;
  const results = useMemo(() => {
    // A piece can move between pages when the catalogue changes in between.
    const seen = new Set<string>();
    return (pages ?? [])
      .flatMap(p => p.items)
      .filter(p => !seen.has(p.id) && !!seen.add(p.id));
  }, [pages]);
  return {
    results,
    total: pages?.[0]?.total ?? 0,
    facets: pages?.[0]?.facets ?? NO_FACETS,
    // First load (nothing to show yet).
    loading: enabled && query.isPending,
    error: query.isError,
    hasMore: !!query.hasNextPage,
    loadMore: () => {
      if (query.hasNextPage && !query.isFetchingNextPage) query.fetchNextPage();
    },
    loadingMore: query.isFetchingNextPage,
    refetch: () => {
      query.refetch();
    },
    refreshing: query.isRefetching && !query.isFetchingNextPage,
  };
}

// The filter screen's live counts for the filters being chosen (before
// Apply): only the total and the counts, no pieces.
export function useListingCounts(
  scope: ListingScope,
  filters: ListingFilters,
  enabled: boolean,
) {
  const query = useQuery({
    queryKey: ['storefront', 'listing-counts', ...listingKey(scope, filters)],
    enabled,
    staleTime: STALE,
    placeholderData: keepPreviousData,
    queryFn: () => fetchListing(scope, filters, 0, 0, true),
  });
  return {
    total: query.data?.total ?? null,
    facets: query.data?.facets ?? NO_FACETS,
    loading: query.isFetching,
  };
}
