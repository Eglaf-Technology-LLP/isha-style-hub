import AsyncStorage from '@react-native-async-storage/async-storage';
import { CONFIG } from '@/config';

// What Home needs to draw, kept on the phone (client, 29 Dec 2026: the app
// was blank and hung when opened over mobile data; the home call alone took
// up to 3.6 s). src/lib/catalog.ts saves each part when it comes from the
// database, and before the first page is drawn puts the saved ones in place
// (primeHomeFromPhone), so Home shows at once.
//
// The random rows still change on every opening: the home call made while
// the app is open is saved for the next opening, not swapped in under the
// customer's finger (pull to refresh shows a new one at once). A part older
// than 12 hours isn't used (user, 29 Dec 2026): Home then loads as before.
// Product pages, the bag and checkout always read the database, so prices
// and stock there are today's.

export type HomePart = 'home' | 'summary' | 'categories' | 'hero';
const PARTS: HomePart[] = ['home', 'summary', 'categories', 'hero'];
const MAX_AGE_MS = 12 * 60 * 60 * 1000;

// One copy per database (live / stage). v1: the shape of what is saved; a
// new shape gets a new number, so an old copy is never read as the new one.
const keyOf = (part: HomePart) => `allboutiqs-home:v1:${CONFIG.appEnv}:${part}`;

export interface SavedPart {
  at: number;
  raw: unknown;
}

// Keeps a part as the database sent it, with the time. Never in the way:
// a failure just means no copy next time.
export function saveHomePart(part: HomePart, raw: unknown): void {
  AsyncStorage.setItem(
    keyOf(part),
    JSON.stringify({ at: Date.now(), raw }),
  ).catch(() => undefined);
}

// The saved parts that are less than 12 hours old.
export async function readHomeParts(): Promise<
  Partial<Record<HomePart, SavedPart>>
> {
  const found: Partial<Record<HomePart, SavedPart>> = {};
  try {
    const values = await AsyncStorage.getMany(PARTS.map(keyOf));
    for (const part of PARTS) {
      const value = values[keyOf(part)];
      if (!value) continue;
      try {
        const saved = JSON.parse(value) as SavedPart;
        if (typeof saved?.at === 'number' && Date.now() - saved.at < MAX_AGE_MS)
          found[part] = saved;
      } catch {
        // A damaged copy is skipped; the part loads from the database.
      }
    }
  } catch {
    // Storage unavailable: Home loads as before.
  }
  return found;
}
