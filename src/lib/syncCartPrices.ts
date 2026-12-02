import { useCallback, useEffect, useRef, useState } from 'react';
import {
  asStockLine,
  groupCart,
  groupKeyOf,
  groupLimit,
  groupLines,
} from './cartSplit';
import { customisationPrice, rechargeAt } from './customisation';
import {
  readSoldOutSetup,
  SoldOutTerms,
  soldOutTermsFor,
  takesSoldOutOrders,
} from './soldOutMadeToOrder';
import { CartItem, cartLineKey, useCart } from './stores';
import { supabase } from './supabase';
import { toast } from './toast';

// A line that can't be bought as it is: not enough stock in its size, and
// the boutique doesn't make it to order ("Hide that size" or no choice). The
// bag and checkout block Checkout / Pay until the customer picks another
// size or removes it (website 78c3db3, client 28 Nov 2026). The server
// refuses it anyway (adjust_stock), but only after the whole checkout.
export interface CartStockProblem {
  // Pieces left in that size (0 = sold out).
  left: number;
}

export function cartStockProblemText(
  item: CartItem,
  problem: CartStockProblem,
): string {
  const sized = item.selectedOptions.some(o => o.name.toLowerCase() === 'size');
  if (problem.left <= 0)
    return sized
      ? 'This size is sold out – pick another size or remove it.'
      : 'This piece is sold out – please remove it.';
  return sized
    ? `Only ${problem.left} left in this size – lower the quantity or pick another size.`
    : `Only ${problem.left} left – lower the quantity.`;
}

// A line as checked: a change of size or quantity is a new check.
const checkedLineKey = (i: CartItem) =>
  `${cartLineKey(i)}:${i.variantId}:${i.quantity}`;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface ProductRow {
  id: string;
  price: number | string;
  stock_quantity: number | null;
  is_active: boolean | null;
  approval_status: string | null;
  made_to_order: boolean | null;
  sold_out_action: string | null;
  sold_out_extra_amount: number | null;
  sold_out_extra_pct: number | null;
  sold_out_extra_days: number | null;
}

interface VariantRow {
  id: string;
  price: number | string | null;
  stock: number | null;
}

export interface GroupLimit {
  max: number;
  // The limit is the stock (nothing is made to order).
  stockOnly: boolean;
}

// What the last stock read found, kept so the bag's + / - can split a piece
// at once (the read runs again after each change).
export interface StockSnapshot {
  products: Map<string, ProductRow>;
  variants: Map<string, VariantRow>;
}

export interface Reconciled {
  items: CartItem[];
  problems: Map<string, CartStockProblem>;
  // Group key -> the most pieces it can have (cartSplit.ts groupLimit).
  limits: Map<string, GroupLimit>;
  // What moved on its own (stock or price), for the customer's notes.
  soldOutSince: { item: CartItem; fromStock: number; madeToOrder: number }[];
  backInStock: CartItem[];
  lowered: { item: CartItem; quantity: number }[];
  priceMoved: boolean;
}

const sameTerms = (a: SoldOutTerms | null, b: SoldOutTerms | null) =>
  a === b ||
  (!!a &&
    !!b &&
    a.extra === b.extra &&
    a.days === b.days &&
    (a.pct ?? null) === (b.pct ?? null));

// The website's reconcileCart (Stage-allboutiqs.com-Main f3a5785). Each
// piece in the bag at today's price and stock: from stock first (its size's
// stock shared, in bag order, by every line of that size), the rest made to
// order when the boutique makes it (up to 10), otherwise flagged when there
// isn't enough stock. `override` sets one piece's quantity (the bag's + / -).
// Pure: the same bag and stock give the same bag back.
export function reconcileCart(
  items: CartItem[],
  snap: StockSnapshot,
  override?: { key: string; quantity: number },
): Reconciled {
  const out: CartItem[] = [];
  const problems = new Map<string, CartStockProblem>();
  const limits = new Map<string, GroupLimit>();
  const used = new Map<string, number>();
  const result: Reconciled = {
    items: out,
    problems,
    limits,
    soldOutSince: [],
    backInStock: [],
    lowered: [],
    priceMoved: false,
  };

  for (const g of groupCart(items)) {
    const total = override?.key === g.key ? override.quantity : g.quantity;
    const first = g.lines.find(l => !l.soldOutTerms) ?? g.lines[0];
    const product = snap.products.get(first.productId);
    const variant = UUID_RE.test(first.variantId)
      ? snap.variants.get(first.variantId)
      : undefined;
    if (!product) {
      // Not read (yet): left as it is.
      out.push(...g.lines);
      continue;
    }
    // The stock checkout takes from: the variant's, or the product's own.
    const source = variant ? `v:${variant.id}` : `p:${product.id}`;
    const stock = variant
      ? Number(variant.stock ?? 0)
      : Number(product.stock_quantity ?? 0);
    const available = stock - (used.get(source) ?? 0);
    const listing = !!product.made_to_order;

    // Today's price for the piece as from stock; a customised piece keeps
    // its customisation on top - a % charge worked out again on the new
    // price, an old ₹ one as it was.
    let stockLine = asStockLine(first, g.key);
    const variantPrice = variant?.price == null ? null : Number(variant.price);
    const base = variantPrice ?? Number(product.price);
    if (Number.isFinite(base)) {
      const oldAmount = Number(stockLine.price.amount);
      const oldBase =
        stockLine.basePrice != null ? Number(stockLine.basePrice) : oldAmount;
      const customisation = stockLine.customisation?.pct
        ? rechargeAt(stockLine.customisation, base)
        : null;
      const customExtra = customisation
        ? customisationPrice(customisation)
        : stockLine.customisation
        ? oldAmount - oldBase
        : 0;
      const amount = Math.round((base + customExtra) * 100) / 100;
      if (Math.abs(amount - oldAmount) >= 0.01) result.priceMoved = true;
      stockLine = {
        ...stockLine,
        price: { ...stockLine.price, amount: String(amount) },
        ...(stockLine.customisation ? { basePrice: String(base) } : {}),
        ...(customisation ? { customisation } : {}),
      };
    }

    const setup = readSoldOutSetup(product);
    const terms =
      !listing && takesSoldOutOrders(setup) && Number.isFinite(base)
        ? soldOutTermsFor(setup, base)
        : null;
    if (g.terms && terms && !sameTerms(g.terms, terms))
      result.priceMoved = true;
    limits.set(g.key, {
      max: groupLimit({
        available,
        takesMadeToOrder: !!terms,
        listingMadeToOrder: listing,
      }),
      stockOnly: !listing && !terms,
    });

    const lines = groupLines(stockLine, total, {
      available,
      terms,
      listingMadeToOrder: listing,
    });
    out.push(...lines);
    const quantity = lines.reduce((s, l) => s + l.quantity, 0);
    const madeToOrder = lines.reduce(
      (s, l) => s + (l.soldOutTerms ? l.quantity : 0),
      0,
    );
    if (!listing)
      used.set(source, (used.get(source) ?? 0) + (quantity - madeToOrder));

    // Not made to order and not enough stock: the customer lowers or
    // removes it.
    if (!listing && !terms && total > available && lines[0])
      problems.set(checkedLineKey(lines[0]), {
        left: Math.max(0, available),
      });
    if (quantity < total) result.lowered.push({ item: stockLine, quantity });
    // Stock that moved since the bag was last checked (not the customer's
    // own + / -).
    if (override?.key !== g.key && terms && quantity === g.quantity) {
      if (madeToOrder > g.madeToOrder)
        result.soldOutSince.push({
          item: stockLine,
          fromStock: quantity - madeToOrder,
          madeToOrder,
        });
      else if (madeToOrder < g.madeToOrder) result.backInStock.push(stockLine);
    }
  }
  return result;
}

// Key order doesn't matter when comparing two bags.
const canonical = (v: unknown): string => {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter(k => o[k] !== undefined)
      .sort()
      .map(k => `${JSON.stringify(k)}:${canonical(o[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v);
};
export const sameCart = (a: CartItem[], b: CartItem[]) =>
  canonical(a) === canonical(b);

const lineName = (i: CartItem) => {
  const size = i.selectedOptions.find(
    o => o.name.toLowerCase() === 'size',
  )?.value;
  return `"${i.productName}"${size ? ` in size ${size}` : ''}`;
};

const NO_PROBLEMS: ReadonlyMap<string, CartStockProblem> = new Map();
const NO_LIMITS: ReadonlyMap<string, GroupLimit> = new Map();

// The website's src/hooks/useSyncCartPrices.ts (c9475fd, 968958f, 78c3db3,
// f3a5785), run while the bag or checkout is open.
//
// A bag keeps the price each piece had when it was added. Prices can change
// since then, so the bag and checkout pull today's price for each line and
// say so when one moved. A customised line keeps its customisation on top of
// the new base price - a % charge worked out again on it, an old ₹ one as it
// was.
//
// Stock moves too: pieces of a size that has sold out since become made to
// order when the boutique makes it (only the pieces above the stock, with
// the extra charge and days), and ones back in stock go back to the normal
// price - the customer is told either way, before checkout. The server
// applies the same rule when the order is placed
// (order_item_sold_out_made_to_order).
//
// A piece that is no longer for sale - deleted, switched off, not approved,
// its boutique not approved, or its size gone - leaves the bag with "1 item
// is no longer available and was removed." (client corrections Part 2,
// A23.3). Shoppers can only read live products, so a line whose product
// doesn't come back is one of these.
//
// The app shows one message at a time, so the website's notes are one
// message here, each title and its description on two lines.
export function useSyncCartPrices(enabled = true) {
  const items = useCart(st => st.items);
  const removeItem = useCart(st => st.removeItem);
  const replaceItems = useCart(st => st.replaceItems);
  // Re-check when lines, their sizes or quantities change.
  const linesKey = items.map(checkedLineKey).join(',');
  const [problems, setProblems] =
    useState<ReadonlyMap<string, CartStockProblem>>(NO_PROBLEMS);
  const [limits, setLimits] =
    useState<ReadonlyMap<string, GroupLimit>>(NO_LIMITS);
  const snapshot = useRef<StockSnapshot | null>(null);

  useEffect(() => {
    if (!enabled || items.length === 0) {
      setProblems(NO_PROBLEMS);
      setLimits(NO_LIMITS);
      return;
    }
    let alive = true;
    (async () => {
      const productIds = [...new Set(items.map(i => i.productId))];
      const variantIds = [
        ...new Set(items.map(i => i.variantId).filter(id => UUID_RE.test(id))),
      ];
      const [
        { data: products, error: productsError },
        { data: variants, error: variantsError },
      ] = await Promise.all([
        supabase
          .from('products')
          .select(
            'id, price, stock_quantity, is_active, approval_status, made_to_order, sold_out_action, sold_out_extra_amount, sold_out_extra_pct, sold_out_extra_days',
          )
          .in('id', productIds),
        variantIds.length
          ? supabase
              .from('product_variants')
              .select('id, price, stock')
              .in('id', variantIds)
          : Promise.resolve({ data: [] as VariantRow[], error: null }),
      ]);
      // Only a lookup that worked can say a piece is gone.
      if (!alive || !products || productsError || variantsError) return;
      const snap: StockSnapshot = {
        products: new Map((products as ProductRow[]).map(p => [p.id, p])),
        variants: new Map(
          ((variants ?? []) as VariantRow[]).map(v => [v.id, v]),
        ),
      };
      snapshot.current = snap;
      const current = useCart.getState().items;

      const unavailable = current.filter(item => {
        const product = snap.products.get(item.productId);
        if (
          !product ||
          product.is_active === false ||
          product.approval_status !== 'approved'
        )
          return true;
        return (
          UUID_RE.test(item.variantId) && !snap.variants.has(item.variantId)
        );
      });
      if (unavailable.length) {
        unavailable.forEach(item => removeItem(cartLineKey(item)));
        const names = [...new Set(unavailable.map(i => i.productName))];
        const n = groupCart(unavailable).length;
        toast(
          `${n} ${n === 1 ? 'item is' : 'items are'} no longer available and ${
            n === 1 ? 'was' : 'were'
          } removed.\n${names.join(', ')}`,
          { important: true },
        );
        // The bag changed: this runs again for what's left.
        return;
      }

      const r = reconcileCart(current, snap);
      setProblems(r.problems.size ? r.problems : NO_PROBLEMS);
      setLimits(r.limits);
      if (sameCart(current, r.items)) return;
      replaceItems(r.items);
      const madeNote =
        'The boutique will make it for you. Check the extra charge and the longer delivery time in your cart.';
      const messages = [
        ...r.soldOutSince.map(
          s =>
            (s.fromStock > 0
              ? `Only ${s.fromStock} of ${lineName(s.item)} ${
                  s.fromStock === 1 ? 'is' : 'are'
                } left in stock - the other ${s.madeToOrder} ${
                  s.madeToOrder === 1 ? 'is' : 'are'
                } now made to order`
              : `${lineName(s.item)} has sold out - it's now made to order`) +
            `\n${madeNote}`,
        ),
        r.backInStock.length > 0 &&
          `${r.backInStock.map(lineName).join(', ')} is back in stock\n` +
            'Those pieces now ship from stock, without the made-to-order charge.',
        ...r.lowered.map(
          l =>
            `${lineName(l.item)}: the quantity is now ${l.quantity}\n` +
            "That's the most you can order of it right now.",
        ),
        r.priceMoved &&
          'Prices in your cart were updated\n' +
            "Your cart now shows today's prices, GST included.",
      ].filter((m): m is string => !!m);
      if (messages.length) toast(messages.join('\n\n'), { important: true });
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, linesKey]);

  // A piece's quantity from the bag's + / -: split at once with the last
  // stock read (from stock first, the rest made to order), checked again by
  // the read that follows.
  const setGroupQuantity = useCallback(
    (key: string, quantity: number) => {
      const current = useCart.getState().items;
      if (quantity <= 0) {
        replaceItems(current.filter(i => groupKeyOf(i) !== key));
        return;
      }
      const snap = snapshot.current;
      if (!snap) {
        // No stock read yet: the stock line takes the change (the read
        // fixes it).
        const lines = current.filter(i => groupKeyOf(i) === key);
        const target = lines.find(l => !l.soldOutTerms) ?? lines[0];
        if (!target) return;
        const others = lines.reduce(
          (s, l) => (l === target ? s : s + l.quantity),
          0,
        );
        replaceItems(
          current.map(i =>
            i === target
              ? { ...i, quantity: Math.max(1, quantity - others) }
              : i,
          ),
        );
        return;
      }
      const r = reconcileCart(current, snap, { key, quantity });
      setProblems(r.problems.size ? r.problems : NO_PROBLEMS);
      setLimits(r.limits);
      if (!sameCart(current, r.items)) replaceItems(r.items);
    },
    [replaceItems],
  );

  // A line changed since its check isn't blocked meanwhile (the server
  // still checks it).
  const stockProblem = (item: CartItem) =>
    problems.get(checkedLineKey(item)) ?? null;
  // The most pieces of this line's piece (null until the stock is read).
  const limitFor = (item: CartItem) => limits.get(groupKeyOf(item)) ?? null;
  return {
    stockProblem,
    hasStockProblem: items.some(i => problems.has(checkedLineKey(i))),
    limitFor,
    setGroupQuantity,
  };
}
