import { View } from 'react-native';
import { AppHeader } from '@/components/AppHeader';
import { Listing } from '@/components/Listing';
import { useBoutiques, useCategories, useStoreSummary } from '@/lib/catalog';
import { readFilters } from '@/lib/listing';
import { useGo, useParams } from '@/navigation';

// /category/<slug>?sort=&min=&max=&cat=&boutique=&size=&color=&availability=&stock=1&sale=1&search=
// - the website's links ("all" = every category). The pieces come from the
// database 24 at a time (Listing, storefront_listing).
export default function CategoryScreen() {
  const go = useGo();
  const params = useParams<'Category'>();
  const { slug } = params;
  const { data: categories = [], isSuccess: categoriesLoaded } =
    useCategories();
  const { data: boutiques = [] } = useBoutiques();
  // Which categories / boutiques have live pieces (chips, Filter lists).
  const { data: summary } = useStoreSummary();
  const category = categories.find(c => c.slug === slug) ?? null;
  const live = categories.filter(c => summary?.categories.has(c.id));
  const liveBoutiques = boutiques.filter(b => summary?.boutiques.has(b.id));
  const initial = readFilters(params);
  // As the website's listing (Category.tsx): "The Sale", "New In",
  // "Ready to Ship", else "Shop All".
  const title = initial.search
    ? `"${initial.search}"`
    : slug === 'all'
    ? initial.sale
      ? 'The Sale'
      : initial.sort === 'newest'
      ? 'New In'
      : initial.availability === 'ready'
      ? 'Ready to Ship'
      : 'Shop All'
    : category?.name ?? '';

  return (
    <View style={{ flex: 1 }}>
      <AppHeader back title={title} />
      <Listing
        // A new link (category or filters) starts fresh.
        key={JSON.stringify(params)}
        scope={{
          categoryId: slug === 'all' ? null : category?.id ?? null,
          vendorId: null,
        }}
        ready={slug === 'all' || !!category}
        notFound={slug !== 'all' && categoriesLoaded && !category}
        initial={initial}
        categories={live}
        boutiques={liveBoutiques}
        onCategory={c =>
          go(`/category/${c ? c.slug : 'all'}`, { replace: true })
        }
      />
    </View>
  );
}
