import { Scissors } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';
import { madeToOrderLineNote, SoldOutTerms } from '@/lib/soldOutMadeToOrder';
import { colors, fonts } from '@/theme';

// A bag / checkout line for a sold-out size the boutique makes to order
// (the website's MadeToOrderLineNote): a "Make to order" tag (website
// 6008382: the Ready to Ship "When sold out" choice, not the Made to Order
// listing type), then "This
// size is sold out, so the boutique makes it for you · +₹210 (10%) per
// made piece · estimated 5 extra days · no Cash on Delivery". fromStock /
// madeToOrder: part of the piece is in stock ("Only 2 in stock, so the
// boutique makes the other 3 for you", website f3a5785).
export function MadeToOrderLineNote({
  terms,
  fromStock = 0,
  madeToOrder = 0,
}: {
  terms: SoldOutTerms | null | undefined;
  fromStock?: number;
  madeToOrder?: number;
}) {
  if (!terms) return null;
  return (
    <View style={styles.wrap}>
      <View style={styles.badge}>
        <Scissors size={11} color={colors.foreground} strokeWidth={1.8} />
        <Text style={styles.badgeText}>Make to order</Text>
      </View>
      <Text style={styles.text}>
        {madeToOrderLineNote(terms, fromStock, madeToOrder)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 6, gap: 3 },
  badge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(181,138,74,0.15)',
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  badgeText: {
    fontFamily: fonts.sansMedium,
    fontSize: 10,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: colors.foreground,
  },
  text: {
    fontFamily: fonts.sans,
    fontSize: 12,
    lineHeight: 17,
    color: colors.mutedForeground,
  },
});
