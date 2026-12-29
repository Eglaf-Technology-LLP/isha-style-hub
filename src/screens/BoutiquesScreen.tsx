import { Image } from 'react-native';
import { useGo } from '@/navigation';
import { BadgeCheck } from 'lucide-react-native';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { AppHeader } from '@/components/AppHeader';
import { Eyebrow, Placeholder, Sans, Serif, Touch } from '@/components/ui';
import { boutiqueCardPicture, useLiveBoutiques } from '@/lib/catalog';
import { sizedPhoto } from '@/lib/photo';
import { colors, fonts } from '@/theme';

// Every approved boutique with at least one live product, with a cover photo
// and its live piece count, busiest first - the website's /boutiques page.
// No "0 pieces" cards: they make the shop look empty (client, 24 Nov 2026).
// Nothing until both lists have loaded. Counts and covers come from the
// database (storefront_summary), not the whole catalogue.
export default function Boutiques() {
  const go = useGo();
  const live = useLiveBoutiques();
  const isLoading = live.isLoading;
  const cards = live.data.map(x => ({
    b: x.boutique,
    pieces: x.pieces,
    // The phone banner, else a piece's photo; never the wide banner
    // (website a94e33f).
    cover: boutiqueCardPicture(x.boutique, x.cover),
  }));

  return (
    <View style={{ flex: 1 }}>
      <AppHeader />
      <FlatList
        data={cards}
        keyExtractor={c => c.b.id}
        contentContainerStyle={{ padding: 16, gap: 16 }}
        ListHeaderComponent={
          <View style={{ alignItems: 'center', paddingVertical: 12 }}>
            <Eyebrow>The boutiques</Eyebrow>
            <Serif style={{ fontSize: 28, marginTop: 6, textAlign: 'center' }}>
              Independent labels,{'\n'}
              <Text
                style={{ fontFamily: fonts.serifItalic, color: colors.primary }}
              >
                one address
              </Text>
            </Serif>
          </View>
        }
        ListEmptyComponent={
          isLoading ? undefined : (
            <Sans
              style={{ textAlign: 'center', color: colors.mutedForeground }}
            >
              Boutiques are joining soon.
            </Sans>
          )
        }
        renderItem={({ item: { b, pieces, cover } }) => (
          <Touch style={styles.card} onPress={() => go(`/store/${b.slug}`)}>
            <View style={styles.cover}>
              {cover ? (
                <Image
                  source={{ uri: sizedPhoto(cover, 720) }}
                  style={StyleSheet.absoluteFill}
                  resizeMode="cover"
                />
              ) : (
                <Placeholder label={b.name} dark />
              )}
            </View>
            <View style={styles.body}>
              <View style={styles.logo}>
                {b.logo_url ? (
                  <Image
                    source={{ uri: sizedPhoto(b.logo_url, 720) }}
                    style={StyleSheet.absoluteFill}
                    resizeMode="cover"
                  />
                ) : (
                  <Serif style={{ fontSize: 20, color: colors.primary }}>
                    {b.name.charAt(0)}
                  </Serif>
                )}
              </View>
              <View style={{ flex: 1 }}>
                <View
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
                >
                  <Serif style={styles.name} numberOfLines={1}>
                    {b.name}
                  </Serif>
                  {b.is_verified ? (
                    <BadgeCheck size={17} color={colors.gold} />
                  ) : null}
                </View>
                {/* Name in big text, the boutique code small just below it
                    (as the website's boutique boards). */}
                {b.boutique_code ? (
                  <Text style={styles.code}>{b.boutique_code}</Text>
                ) : null}
                <Text style={styles.pieces}>
                  {pieces} {pieces === 1 ? 'piece' : 'pieces'}
                </Text>
              </View>
            </View>
          </Touch>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.ivory,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  cover: { height: 170, overflow: 'hidden' },
  body: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  logo: {
    width: 46,
    height: 46,
    borderRadius: 23,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.goldSoft,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  name: { flexShrink: 1, fontSize: 24, lineHeight: 30 },
  code: {
    fontFamily: fonts.sans,
    fontSize: 12,
    letterSpacing: 2.2,
    color: colors.mutedForeground,
    marginTop: 2,
  },
  pieces: {
    fontFamily: fonts.sans,
    fontSize: 11,
    letterSpacing: 1.6,
    textTransform: 'uppercase',
    color: colors.mutedForeground,
    marginTop: 3,
  },
});
