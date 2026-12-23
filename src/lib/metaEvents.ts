import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AppEventsLogger, Settings } from 'react-native-fbsdk-next';
import { CONFIG } from '@/config';
import type { CartItem } from '@/lib/stores';

// Meta (Facebook) app events for the client's Ads Manager: the app's side of
// the website's Meta Pixel (its src/lib/metaPixel.ts, client 28 Nov 2026),
// through the Facebook SDK (react-native-fbsdk-next).
//
// Standard events, as the website sends them:
// - ViewContent       a product page          (fb_mobile_content_view)
// - AddToCart         Add to bag, Buy now, reorder (fb_mobile_add_to_cart)
// - InitiateCheckout  the checkout page        (fb_mobile_initiated_checkout)
// - Purchase          "Your order is placed", once per order (fb_mobile_purchase)
// The SDK itself adds app installs and app opens. Amounts are in rupees
// (INR), as the customer saw them.
//
// Off until the client's Facebook app is set up (README, "Meta app
// events"): CONFIG.metaAppEvents, and only a live build sends - as only the
// live website has the pixel, so test taps never reach Ads Manager. While
// it's off the SDK is never even loaded: on Android its events module needs
// the SDK started with an app ID, and loading it without one would crash.

type Logger = typeof AppEventsLogger;
type Params = Record<string, string | number>;

let logger: Logger | null | undefined;

function meta(): Logger | null {
  if (logger !== undefined) return logger;
  logger = null;
  if (!CONFIG.metaAppEvents || (CONFIG.appEnv as string) !== 'live')
    return null;
  try {
    // The SDK reads the app ID and client token from strings.xml /
    // Info.plist and waits (AutoInitEnabled false) until it is started here.
    const settings: typeof Settings =
      require('react-native-fbsdk-next/src/FBSettings').default;
    settings.initializeSDK();
    logger = require('react-native-fbsdk-next/src/FBAppEventsLogger')
      .default as Logger;
  } catch {
    logger = null;
  }
  return logger;
}

function send(event: string, value: number | null, params: Params) {
  const log = meta();
  if (!log) return;
  try {
    if (value == null) log.logEvent(event, params);
    else log.logEvent(event, value, params);
  } catch {
    // Tracking must never break the shop.
  }
}

const rupees = (n: number) => Math.round(n * 100) / 100;

interface Line {
  id: string;
  quantity: number;
  item_price: number;
}

// fb_content_id / fb_content / value in Meta's standard shape (the SDK
// takes text and numbers, so the lists go as JSON).
function lineParams(lines: Line[]): { params: Params; value: number } {
  return {
    params: {
      fb_content_id: JSON.stringify([...new Set(lines.map(l => l.id))]),
      fb_content: JSON.stringify(lines),
      fb_content_type: 'product',
      fb_num_items: lines.reduce((n, l) => n + l.quantity, 0),
      fb_currency: 'INR',
    },
    value: rupees(lines.reduce((sum, l) => sum + l.item_price * l.quantity, 0)),
  };
}

const cartLines = (items: CartItem[]): Line[] =>
  items.map(i => ({
    id: i.productId,
    quantity: i.quantity,
    item_price: rupees(Number(i.price.amount) || 0),
  }));

export function metaViewContent(product: {
  id: string;
  name: string;
  price: number;
}) {
  send('fb_mobile_content_view', rupees(Number(product.price) || 0), {
    fb_content_id: JSON.stringify([product.id]),
    fb_content_type: 'product',
    fb_description: product.name,
    fb_currency: 'INR',
  });
}

export function metaAddToCart(items: CartItem[]) {
  if (items.length === 0) return;
  const { params, value } = lineParams(cartLines(items));
  send(
    'fb_mobile_add_to_cart',
    value,
    items.length === 1
      ? { ...params, fb_description: items[0].productName }
      : params,
  );
}

export function metaInitiateCheckout(items: CartItem[]) {
  if (items.length === 0) return;
  const { params, value } = lineParams(cartLines(items));
  send('fb_mobile_initiated_checkout', value, params);
}

// Orders already reported from this phone, so opening "Your order is
// placed" again doesn't count the sale twice (the website keeps the same
// list in the browser).
const PURCHASES_KEY = 'allboutiqs-meta-purchases';
// An order older than this is an old order opened again, not a new sale.
const PURCHASE_FRESH_MS = 24 * 60 * 60 * 1000;
// Orders handled since the app started: the page can ask twice (the order
// list refreshes) before the saved list is written.
const purchasesNow = new Set<string>();

export async function metaPurchase(order: {
  id: string;
  total: number;
  created_at?: string | null;
  items: { product_id: string; quantity: number; price: number }[];
}) {
  const log = meta();
  if (!log || purchasesNow.has(order.id)) return;
  purchasesNow.add(order.id);
  if (
    order.created_at &&
    Date.now() - new Date(order.created_at).getTime() > PURCHASE_FRESH_MS
  )
    return;
  let sent: string[] = [];
  try {
    const saved = JSON.parse(
      (await AsyncStorage.getItem(PURCHASES_KEY)) || '[]',
    );
    if (Array.isArray(saved)) sent = saved;
  } catch {
    sent = [];
  }
  if (sent.includes(order.id)) return;
  const { params } = lineParams(
    order.items.map(i => ({
      id: i.product_id,
      quantity: i.quantity,
      item_price: rupees(Number(i.price) || 0),
    })),
  );
  try {
    // value: what the order came to (goods, delivery, COD fee, less any
    // discount), including any part paid from the wallet - as the website.
    log.logPurchase(rupees(Number(order.total) || 0), 'INR', {
      ...params,
      fb_order_id: order.id,
    });
  } catch {
    return;
  }
  await AsyncStorage.setItem(
    PURCHASES_KEY,
    JSON.stringify([...sent, order.id].slice(-50)),
  ).catch(() => undefined);
}
