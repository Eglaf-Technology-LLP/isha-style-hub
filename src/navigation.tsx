import {
  CommonActions,
  getStateFromPath,
  LinkingOptions,
  NavigatorScreenParams,
  StackActions,
  useNavigation,
  useRoute,
  RouteProp,
} from '@react-navigation/native';
import { useCallback } from 'react';
import { Linking } from 'react-native';
import { CONFIG } from '@/config';
import { LEGAL_DOCS, LEGAL_PATHS, LegalDocKey } from '@/content/legal';
import { notificationPath } from '@/lib/notifications';
import { initialPush, markPushRead, onPushOpened, PushData } from '@/lib/push';

// The website's path of each policy / info page the app has ("/faq" -> "faq").
export const LEGAL_DOC_BY_PATH: Record<string, LegalDocKey> =
  Object.fromEntries(
    (Object.keys(LEGAL_DOCS) as LegalDocKey[]).map(k => [LEGAL_PATHS[k], k]),
  );

// Every screen and its parameters. Tabs live inside the root stack, so
// product, listing, search and bag open on top of the tab bar (Myntra-style).
export type TabParams = {
  Home: undefined;
  Categories: undefined;
  Boutiques: undefined;
  Wishlist: undefined;
  Profile: undefined;
};

export type RootParams = {
  Tabs: NavigatorScreenParams<TabParams> | undefined;
  Product: { id: string };
  // slug plus the website's listing parameters (sort, min, max, cat, boutique,
  // size, color, availability, stock, sale, search).
  Category: { slug: string } & Record<string, string | undefined>;
  Store: { slug: string };
  Search: undefined;
  Bag: undefined;
  SignIn: { mode?: string } | undefined;
  Orders: undefined;
  Order: { id: string };
  Password: undefined;
  MyProfile: undefined;
  Addresses: undefined;
  Wallet: undefined;
  DeleteAccount: undefined;
  Invoice: { id: string };
  Notifications: undefined;
  Legal: { doc: LegalDocKey };
  // The complaint form (a pop-up on the website, no page of its own).
  Complaint: undefined;
  Checkout: { buyNow?: string } | undefined;
  OrderPlaced: { id: string };
};

// A tapped push notification opens what its bell notice links to: an order
// notice opens that order, anything else the bell. The notice is read.
function pushUrl(d: PushData): string {
  if (d.notificationId) markPushRead(d.notificationId);
  const path = notificationPath(d.link);
  return path?.startsWith('/order/')
    ? `allboutiqs://${path.slice(1)}`
    : 'allboutiqs://notifications';
}

// https://allboutiqs.com/product/<id> (and allboutiqs://...) open the same
// screen in the app - the website's own URLs. A push notification opened
// from the tray goes the same way (getInitialURL / subscribe below).
export const linking: LinkingOptions<RootParams> = {
  prefixes: [
    CONFIG.siteUrl,
    CONFIG.siteUrl.replace('https://', 'https://www.'),
    'allboutiqs://',
  ],
  config: {
    screens: {
      Tabs: {
        screens: {
          Home: '',
          Categories: 'categories',
          Boutiques: 'boutiques',
          Wishlist: 'wishlist',
          Profile: 'account',
        },
      },
      Product: 'product/:id',
      Category: 'category/:slug',
      Store: 'store/:slug',
      Search: 'search',
      Bag: 'bag',
      SignIn: 'signin',
      Orders: 'orders',
      Order: 'order/:id',
      Password: 'password',
      MyProfile: 'account/profile',
      Addresses: 'account/addresses',
      Wallet: 'account/wallet',
      DeleteAccount: 'account/delete',
      Invoice: 'invoice/:id',
      Notifications: 'notifications',
      Checkout: 'checkout',
      OrderPlaced: 'order-placed/:id',
      Legal: {
        path: 'legal/:doc',
      },
    },
  },
  // The website's own policy paths (allboutiqs.com/terms, /faq, ...) open
  // the same page in the app.
  getStateFromPath: (path, options) => {
    const page = path.replace(/^\/+/, '').split(/[?#]/)[0];
    const doc = LEGAL_DOC_BY_PATH[`/${page}`];
    return getStateFromPath(doc ? `legal/${doc}` : path, options);
  },
  // Started from a link, else from a push notification (app was closed).
  async getInitialURL() {
    const url = await Linking.getInitialURL();
    if (url) return url;
    const push = await initialPush();
    return push ? pushUrl(push) : null;
  },
  // Links and pushes tapped while the app is running in the background.
  subscribe(listener) {
    const link = Linking.addEventListener('url', ({ url }) => listener(url));
    const stopPush = onPushOpened(d => listener(pushUrl(d)));
    return () => {
      link.remove();
      stopPush();
    };
  },
};

const TAB_PATHS: Record<string, keyof TabParams> = {
  '/': 'Home',
  '/categories': 'Categories',
  '/boutiques': 'Boutiques',
  '/wishlist': 'Wishlist',
  '/account': 'Profile',
  '/profile': 'Profile',
};

// A page is never stacked twice (user, 1 Dec 2026): opening the page that is
// already on screen does nothing, and opening one that is further back goes
// back to it instead of stacking another copy - so Back never has to step
// through the same page again. "The same page" is the same screen with the
// same params (the same product, the same listing and filters); the screens
// the header opens from every page (bag, notifications, search) match by
// screen alone.
const SINGLE_SCREENS: ReadonlySet<keyof RootParams> = new Set([
  'Bag',
  'Notifications',
  'Search',
]);

// Params compared by value, with empty values left out (a link's
// "?sort=" and no sort are the same listing).
const paramsKey = (p: object | undefined) =>
  JSON.stringify(
    Object.entries(p ?? {})
      .filter(([, v]) => v !== undefined && v !== null && v !== '')
      .map(([k, v]) => [k, String(v)])
      .sort(([a], [b]) => a.localeCompare(b)),
  );

// go("/category/all?sale=1") - open a screen by its website path, so screens
// can keep using the same links as the website. { replace: true } swaps the
// current screen instead of stacking a new one. Returns false when the app
// has no screen for that path (the caller can open it on the website).
export function useGo() {
  const navigation = useNavigation();
  return useCallback(
    (href: string, opts: { replace?: boolean } = {}): boolean => {
      const [path, query = ''] = href.split('#')[0].split('?');
      const params: Record<string, string> = {};
      for (const pair of query.split('&').filter(Boolean)) {
        const [k, v = ''] = pair.split('=');
        params[decodeURIComponent(k)] = decodeURIComponent(v);
      }
      const tab = TAB_PATHS[path];
      if (tab) {
        if (navigation.canGoBack())
          navigation.dispatch(StackActions.popToTop());
        navigation.dispatch(
          CommonActions.navigate({ name: 'Tabs', params: { screen: tab } }),
        );
        return true;
      }
      const [, section, id] = path.split('/');
      // /account/profile, /account/addresses, /account/wallet, /account/delete
      const ACCOUNT: Record<string, keyof RootParams> = {
        profile: 'MyProfile',
        addresses: 'Addresses',
        wallet: 'Wallet',
        delete: 'DeleteAccount',
      };
      let name: keyof RootParams | null = null;
      let routeParams: object | undefined;
      if (section === 'account' && id && ACCOUNT[id]) name = ACCOUNT[id];
      else if (section === 'product' && id)
        [name, routeParams] = ['Product', { id }];
      else if (section === 'category' && id)
        [name, routeParams] = ['Category', { slug: id, ...params }];
      else if (section === 'store' && id)
        [name, routeParams] = ['Store', { slug: id }];
      else if (section === 'search') name = 'Search';
      else if (section === 'bag') name = 'Bag';
      else if (section === 'notifications') name = 'Notifications';
      else if (section === 'complaint') name = 'Complaint';
      else if (section === 'checkout')
        [name, routeParams] = ['Checkout', params];
      else if (section === 'order-placed' && id)
        [name, routeParams] = ['OrderPlaced', { id }];
      else if (LEGAL_DOC_BY_PATH[path])
        [name, routeParams] = ['Legal', { doc: LEGAL_DOC_BY_PATH[path] }];
      else if (section === 'signin') [name, routeParams] = ['SignIn', params];
      else if (section === 'orders') name = 'Orders';
      else if (section === 'order' && id)
        [name, routeParams] = ['Order', { id }];
      else if (section === 'invoice' && id)
        [name, routeParams] = ['Invoice', { id }];
      else if (section === 'password')
        [name, routeParams] = ['Password', params];
      if (!name) return false;
      if (!opts.replace) {
        // The root stack: from a tab screen, useNavigation gives the tabs.
        const stack =
          navigation.getState()?.type === 'stack'
            ? navigation
            : navigation.getParent();
        const routes = stack?.getState()?.routes ?? [];
        const single = SINGLE_SCREENS.has(name);
        const want = paramsKey(routeParams);
        let at = -1;
        for (let i = routes.length - 1; i >= 0; i--) {
          const r = routes[i];
          if (
            r.name === name &&
            (single || paramsKey(r.params as object | undefined) === want)
          ) {
            at = i;
            break;
          }
        }
        if (stack && at >= 0) {
          // Already on screen: nothing. Further back: back to that very
          // page (the pages above it close).
          const above = routes.length - 1 - at;
          if (above > 0) stack.dispatch(StackActions.pop(above));
          return true;
        }
      }
      navigation.dispatch(
        opts.replace
          ? StackActions.replace(name, routeParams)
          : StackActions.push(name, routeParams),
      );
      return true;
    },
    [navigation],
  );
}

export function useBack() {
  const navigation = useNavigation();
  const go = useGo();
  return useCallback(
    () => (navigation.canGoBack() ? navigation.goBack() : go('/')),
    [navigation, go],
  );
}

export function useParams<K extends keyof RootParams>() {
  return useRoute<RouteProp<RootParams, K>>().params as NonNullable<
    RootParams[K]
  >;
}
