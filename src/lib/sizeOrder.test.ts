// Sizes show small to big everywhere, joined sizes included (KAP-363 showed
// L-XL before S-M). Same rule as the website's useListing.ts sortSizes.
jest.mock('./supabase', () => ({ supabase: {}, SITE_URL: '' }));
jest.mock('./catalog', () => ({ APP_START_SEED: 1, toProducts: jest.fn() }));

import { sortSizes } from './listing';

const order = (s: string) => sortSizes(s.split(',')).join(',');

test('single sizes go small to big', () => {
  expect(order('3XL,XL,5XL,XS,S,4XL,6XL,L,M,XXL')).toBe(
    'XS,S,M,L,XL,XXL,3XL,4XL,5XL,6XL',
  );
  expect(order('Free Size,6XL,2XL,XL')).toBe('XL,2XL,6XL,Free Size');
});

test('joined sizes go by their first size', () => {
  expect(order('L-XL,S-M')).toBe('S-M,L-XL');
  expect(order('L-XL,M,S-M,L,S')).toBe('S,S-M,M,L,L-XL');
  expect(order('l / xl,S to M')).toBe('S to M,l / xl');
});

test('number sizes and unknown names still sort', () => {
  expect(order('40,8,36')).toBe('8,36,40');
  expect(order('34-36,30-32')).toBe('30-32,34-36');
  expect(order('Custom,S')).toBe('S,Custom');
});
