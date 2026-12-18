import { StyleSheet, View } from 'react-native';
import { AppHeader } from '@/components/AppHeader';
import { Listing } from '@/components/Listing';
import { Button, Sans, Serif } from '@/components/ui';
import { useBoutiques, useCategories, useStoreSummary } from '@/lib/catalog';
import { readFilters } from '@/lib/listing';
import { useGo, useParams } from '@/navigation';
import { colors } from '@/theme';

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
  // The link's category doesn't exist (any more).
  const notFound = slug !== 'all' && categoriesLoaded && !category;
  // One boutique's pieces (?boutique=<id>): "by <Boutique>" under the title.
  const boutique =
    params.boutique && !String(params.boutique).includes(',')
      ? boutiques.find(b => b.id === params.boutique)
      : undefined;

  return (
    <View style={styles.flex}>
      <AppHeader back title={notFound ? 'Collection not found' : title} />
      <Listing
        // A new link (category or filters) starts fresh.
        key={JSON.stringify(params)}
        scope={{
          categoryId: slug === 'all' ? null : category?.id ?? null,
          vendorId: null,
        }}
        ready={slug === 'all' || !!category}
        notFound={notFound}
        initial={initial}
        emptyText={
          initial.search
            ? `Nothing matches "${initial.search}" yet - try another word.`
            : undefined
        }
        header={
          notFound ? (
            <View style={styles.note}>
              <Sans style={styles.muted}>
                This collection may have moved. Explore everything instead.
              </Sans>
              <Button
                label="Shop All"
                variant="outline"
                onPress={() => go('/category/all', { replace: true })}
                style={styles.gap}
              />
            </View>
          ) : boutique ? (
            <View style={styles.note}>
              <Serif style={styles.by}>by {boutique.name}</Serif>
            </View>
          ) : undefined
        }
        categories={live}
        boutiques={liveBoutiques}
        onCategory={c =>
          go(`/category/${c ? c.slug : 'all'}`, { replace: true })
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  note: { paddingHorizontal: 16, paddingTop: 14 },
  muted: { color: colors.mutedForeground },
  gap: { marginTop: 12, alignSelf: 'flex-start' },
  by: { fontSize: 20, color: colors.primary, fontStyle: 'italic' },
});
