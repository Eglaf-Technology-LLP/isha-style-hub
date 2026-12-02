// The bag split (cartSplit.ts, syncCartPrices.ts reconcileCart): website
// f3a5785 cases, run with npm test. Native and network modules are mocked.

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => undefined),
  removeItem: jest.fn(async () => undefined),
}));
jest.mock('./supabase', () => ({ supabase: {}, SITE_URL: '' }));
jest.mock('./auth', () => ({
  useSession: { getState: () => ({ user: null }), subscribe: jest.fn() },
}));
jest.mock('./toast', () => ({ toast: jest.fn() }));

import {
  groupCart,
  groupLines,
  replaceGroupLines,
  stockLinesFirst,
} from './cartSplit';
import { reconcileCart, StockSnapshot } from './syncCartPrices';
import type { CartItem } from './stores';

const V = '11111111-1111-4111-8111-111111111111';
const P = 'prod-1';
const line = (over: Partial<CartItem> = {}): CartItem => ({
  productId: P,
  productName: 'Kurta',
  productImage: null,
  vendorId: 'v1',
  variantId: V,
  variantTitle: 'M',
  price: { amount: '1000', currencyCode: 'INR' },
  quantity: 1,
  selectedOptions: [{ name: 'Size', value: 'M' }],
  ...over,
});
const snap = (stock: number, mto: boolean, listing = false): StockSnapshot => ({
  products: new Map([
    [
      P,
      {
        id: P,
        price: 1000,
        stock_quantity: 0,
        is_active: true,
        approval_status: 'approved',
        made_to_order: listing,
        sold_out_action: mto ? 'made_to_order' : null,
        sold_out_extra_amount: mto ? 100 : null,
        sold_out_extra_pct: null,
        sold_out_extra_days: mto ? 5 : null,
      },
    ],
  ]),
  variants: new Map([[V, { id: V, price: 1000, stock }]]),
});
const terms = { extra: 100, days: 5, pct: null };

test('2 in stock, 5 wanted = 2 + 3 made to order', () => {
  const r = reconcileCart([line({ quantity: 5 })], snap(2, true));
  expect(r.items.map(i => [i.lineId, i.quantity, i.price.amount])).toEqual([
    [undefined, 2, '1000'],
    [`${V}::mto`, 3, '1100'],
  ]);
  expect(r.items[1].soldOutTerms).toEqual(terms);
  expect(r.items[1].basePrice).toBe('1000');
  expect(r.limits.get(V)).toEqual({ max: 12, stockOnly: false });
  expect(r.soldOutSince).toHaveLength(1);
  expect(r.problems.size).toBe(0);
});

test("an old whole-line made-to-order line is split on today's stock", () => {
  const old = line({
    quantity: 3,
    price: { amount: '1100', currencyCode: 'INR' },
    basePrice: '1000',
    soldOutTerms: terms,
  });
  const r = reconcileCart([old], snap(2, true));
  expect(
    r.items.map(i => [i.quantity, i.price.amount, !!i.soldOutTerms]),
  ).toEqual([
    [2, '1000', false],
    [1, '1100', true],
  ]);
  expect(r.items[0].basePrice).toBeUndefined();
  expect(r.priceMoved).toBe(false);
});

test('not made to order: flagged above the stock, + stops at the stock', () => {
  const r = reconcileCart([line({ quantity: 3 })], snap(2, false));
  expect(r.items).toHaveLength(1);
  expect(r.items[0].quantity).toBe(3);
  expect([...r.problems.values()]).toEqual([{ left: 2 }]);
  expect(r.limits.get(V)).toEqual({ max: 2, stockOnly: true });
});

test('+ at the stock adds a made-to-order line; - takes it away again', () => {
  const start = [line({ quantity: 2 })];
  const up = reconcileCart(start, snap(2, true), { key: V, quantity: 3 });
  expect(up.items.map(i => i.quantity)).toEqual([2, 1]);
  expect(up.soldOutSince).toHaveLength(0);
  const down = reconcileCart(up.items, snap(2, true), { key: V, quantity: 2 });
  expect(down.items.map(i => [i.quantity, !!i.soldOutTerms])).toEqual([
    [2, false],
  ]);
});

test('back in stock: the made-to-order line goes', () => {
  const split = reconcileCart([line({ quantity: 5 })], snap(2, true)).items;
  const r = reconcileCart(split, snap(5, true));
  expect(r.items.map(i => [i.quantity, !!i.soldOutTerms])).toEqual([
    [5, false],
  ]);
  expect(r.backInStock).toHaveLength(1);
});

test("a size's stock is shared by its customised and plain pieces", () => {
  const custom = line({
    lineId: 'c1',
    quantity: 2,
    basePrice: '1000',
    price: { amount: '1200', currencyCode: 'INR' },
    customisation: null,
  });
  const plain = line({ quantity: 2 });
  const r = reconcileCart([custom, plain], snap(3, true));
  expect(r.items.map(i => [i.lineId, i.quantity, !!i.soldOutTerms])).toEqual([
    ['c1', 2, false],
    [undefined, 1, false],
    [`${V}::mto`, 1, true],
  ]);
});

test('a Made to Order listing: one line, at most 10', () => {
  const r = reconcileCart([line({ quantity: 12 })], snap(0, false, true));
  expect(r.items.map(i => i.quantity)).toEqual([10]);
  expect(r.lowered).toEqual([expect.objectContaining({ quantity: 10 })]);
});

test('helpers: groups, replace in place, stock lines first', () => {
  const lines = groupLines(line(), 4, {
    available: 1,
    terms,
    listingMadeToOrder: false,
  });
  const other = line({ productId: 'p2', variantId: 'x', quantity: 1 });
  const bag = replaceGroupLines([line({ quantity: 1 }), other], V, lines);
  expect(bag.map(i => i.variantId)).toEqual([V, V, 'x']);
  expect(groupCart(bag)).toHaveLength(2);
  expect(groupCart(bag)[0]).toMatchObject({
    quantity: 4,
    fromStock: 1,
    madeToOrder: 3,
  });
  expect(
    stockLinesFirst([lines[1], other, lines[0]]).map(i => !!i.soldOutTerms),
  ).toEqual([false, false, true]);
});
