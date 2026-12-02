import {
  MADE_TO_ORDER_MAX_QUANTITY,
  type SoldOutTerms,
} from './soldOutMadeToOrder';
import { cartLineKey, type CartItem } from './stores';

// The website's src/lib/cartSplit.ts (Stage-allboutiqs.com-Main f3a5785).
//
// One piece in the bag - a size, or a customised piece - can be two lines
// (client, 2 Dec 2026): the pieces the boutique has in stock at the normal
// price, and, when it makes sold-out sizes to order, the rest made to order
// with its extra charge and days. Stock 2 and 5 wanted = 2 from stock + 3
// made to order; only the 3 pay the extra. The made-to-order line's id is
// the stock line's id + MADE_TO_ORDER_LINE, so the two are one "group": one
// row in the bag, one quantity. The server checks the split again
// (order_item_sold_out_made_to_order, migration 20261202110000).
//
// Limits per group: a piece that isn't made to order - its stock (the bag's
// + stops there); one the boutique makes to order - its stock + 10 made to
// order; a Made to Order listing - 10.

export const MADE_TO_ORDER_LINE = '::mto';

// The group a line belongs to (its stock line's id).
export function groupKeyOf(
  item: Pick<CartItem, 'lineId' | 'variantId'>,
): string {
  const key = cartLineKey(item);
  return key.endsWith(MADE_TO_ORDER_LINE)
    ? key.slice(0, -MADE_TO_ORDER_LINE.length)
    : key;
}

export interface CartGroup {
  key: string;
  lines: CartItem[];
  // Every piece of the group, from stock and made to order.
  quantity: number;
  fromStock: number;
  madeToOrder: number;
  // The made-to-order line's terms, when it has one.
  terms: SoldOutTerms | null;
}

// The bag's groups, in the order their first line appears.
export function groupCart(items: CartItem[]): CartGroup[] {
  const groups = new Map<string, CartGroup>();
  for (const item of items) {
    const key = groupKeyOf(item);
    let g = groups.get(key);
    if (!g) {
      g = {
        key,
        lines: [],
        quantity: 0,
        fromStock: 0,
        madeToOrder: 0,
        terms: null,
      };
      groups.set(key, g);
    }
    g.lines.push(item);
    g.quantity += item.quantity;
    if (item.soldOutTerms) {
      g.madeToOrder += item.quantity;
      g.terms = item.soldOutTerms;
    } else {
      g.fromStock += item.quantity;
    }
  }
  return [...groups.values()];
}

export const groupQuantity = (items: CartItem[], key: string) =>
  items.reduce((sum, i) => (groupKeyOf(i) === key ? sum + i.quantity : sum), 0);

// The most pieces one group can have.
export function groupLimit(opts: {
  available: number;
  takesMadeToOrder: boolean;
  listingMadeToOrder: boolean;
}): number {
  if (opts.listingMadeToOrder) return MADE_TO_ORDER_MAX_QUANTITY;
  const stock = Math.max(0, opts.available);
  return opts.takesMadeToOrder ? stock + MADE_TO_ORDER_MAX_QUANTITY : stock;
}

// How many of `total` pieces come from stock and how many are made to
// order. Without made to order everything counts as from stock (the bag
// flags the pieces above the stock instead).
export function splitQuantity(
  total: number,
  available: number,
  takesMadeToOrder: boolean,
) {
  if (!takesMadeToOrder) return { fromStock: total, madeToOrder: 0 };
  const fromStock = Math.min(total, Math.max(0, available));
  return {
    fromStock,
    madeToOrder: Math.min(total - fromStock, MADE_TO_ORDER_MAX_QUANTITY),
  };
}

const money = (n: number) => String(Math.round(n * 100) / 100);

// A line as the group's line from stock: no made-to-order terms or charge,
// the group's own id (none for a plain size, which is keyed by its variant).
export function asStockLine(item: CartItem, key = groupKeyOf(item)): CartItem {
  const { soldOutTerms, ...rest } = item;
  const amount = Number(item.price.amount) - (soldOutTerms?.extra ?? 0);
  const line: CartItem = {
    ...rest,
    lineId: key === item.variantId ? undefined : key,
    price: { ...item.price, amount: money(amount) },
  };
  if (!line.lineId) delete line.lineId;
  // basePrice is kept for a customised piece (its charge is on top of it).
  if (!item.customisation) delete line.basePrice;
  return line;
}

// The group's lines for `total` pieces. `stockLine` is the group's line as
// from stock (asStockLine, at today's price); `terms` are the boutique's
// made-to-order terms at that price, or null when it doesn't make the size
// to order. A Made to Order listing is one line, up to 10.
export function groupLines(
  stockLine: CartItem,
  total: number,
  opts: {
    available: number;
    terms: SoldOutTerms | null;
    listingMadeToOrder: boolean;
  },
): CartItem[] {
  if (opts.listingMadeToOrder) {
    const quantity = Math.min(total, MADE_TO_ORDER_MAX_QUANTITY);
    return quantity > 0 ? [{ ...stockLine, quantity }] : [];
  }
  const { fromStock, madeToOrder } = splitQuantity(
    total,
    opts.available,
    !!opts.terms,
  );
  const lines: CartItem[] = [];
  if (fromStock > 0) lines.push({ ...stockLine, quantity: fromStock });
  if (madeToOrder > 0 && opts.terms) {
    const base = stockLine.basePrice ?? stockLine.price.amount;
    lines.push({
      ...stockLine,
      lineId: groupKeyOf(stockLine) + MADE_TO_ORDER_LINE,
      quantity: madeToOrder,
      price: {
        ...stockLine.price,
        amount: money(Number(stockLine.price.amount) + opts.terms.extra),
      },
      basePrice: base,
      soldOutTerms: opts.terms,
    });
  }
  return lines;
}

// The bag with one group's lines swapped for `lines` (where the group was,
// or at the end when it is new).
export function replaceGroupLines(
  items: CartItem[],
  key: string,
  lines: CartItem[],
): CartItem[] {
  const at = items.findIndex(i => groupKeyOf(i) === key);
  const rest = items.filter(i => groupKeyOf(i) !== key);
  if (at < 0) return [...rest, ...lines];
  const before = items.slice(0, at).filter(i => groupKeyOf(i) !== key);
  return [...before, ...lines, ...rest.slice(before.length)];
}

// Pieces from stock first when the order is saved: the server counts a
// made-to-order line against the stock lines before it.
export const stockLinesFirst = (items: CartItem[]) =>
  [...items].sort(
    (a, b) => Number(!!a.soldOutTerms) - Number(!!b.soldOutTerms),
  );
