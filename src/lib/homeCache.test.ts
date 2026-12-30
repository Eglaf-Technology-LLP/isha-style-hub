// Home saved on the phone (homeCache.ts, catalog.ts primeHomeFromPhone):
// a copy under 12 hours old shows at once, an older one isn't used, and the
// new random home made on opening is saved for next time, not swapped in.
const mockStore: Record<string, string> = {};
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getMany: jest.fn(async (keys: string[]) =>
      Object.fromEntries(keys.map(k => [k, mockStore[k] ?? null])),
    ),
    setItem: jest.fn(async (k: string, v: string) => {
      mockStore[k] = v;
    }),
  },
}));
const mockRpc = jest.fn();
jest.mock('./supabase', () => ({
  supabase: { rpc: (...args: unknown[]) => mockRpc(...args) },
  SITE_URL: '',
}));

import { QueryClient } from '@tanstack/react-query';
import { primeHomeFromPhone, type StoreHome } from './catalog';
import { readHomeParts } from './homeCache';

const HOUR = 60 * 60 * 1000;
const key = (part: string) => `allboutiqs-home:v1:live:${part}`;
const save = (part: string, raw: unknown, ageMs: number) => {
  mockStore[key(part)] = JSON.stringify({ at: Date.now() - ageMs, raw });
};
const homeRaw = (saleTotal: number) => ({
  newest: [],
  handpicked: [],
  sale: [],
  reels: [],
  sale_total: saleTotal,
  arch_covers: {},
  covers: {},
  google_reviews: null,
});
const flush = () =>
  new Promise<void>(resolve => setTimeout(() => resolve(), 0));
// No garbage-collection timers, so the test run can end.
const newClient = () =>
  new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });

beforeEach(() => {
  for (const k of Object.keys(mockStore)) delete mockStore[k];
  mockRpc.mockReset();
});

test('a part saved under 12 hours ago is read, an older one is not', async () => {
  save('home', homeRaw(1), 11 * HOUR);
  save('summary', { total: 5 }, 13 * HOUR);
  mockStore['allboutiqs-home:v1:stage:categories'] = JSON.stringify({
    at: Date.now(),
    raw: [],
  });
  const found = await readHomeParts();
  expect(Object.keys(found)).toEqual(['home']);
});

test('the saved home shows; the new one is saved for the next opening', async () => {
  save('home', homeRaw(7), 2 * HOUR);
  mockRpc.mockResolvedValue({ data: homeRaw(99), error: null });
  const client = newClient();

  await primeHomeFromPhone(client);
  await flush();

  const shown = client.getQueryData<StoreHome>(['storefront', 'home']);
  expect(shown?.saleTotal).toBe(7);
  expect(mockRpc).toHaveBeenCalledWith('storefront_home');
  expect(JSON.parse(mockStore[key('home')]).raw.sale_total).toBe(99);
  expect(
    client.getQueryData<StoreHome>(['storefront', 'home'])?.saleTotal,
  ).toBe(7);
});

test('nothing saved (or too old): Home loads from the database as before', async () => {
  save('home', homeRaw(7), 13 * HOUR);
  const client = newClient();

  await primeHomeFromPhone(client);

  expect(client.getQueryData(['storefront', 'home'])).toBeUndefined();
  expect(mockRpc).not.toHaveBeenCalled();
});
