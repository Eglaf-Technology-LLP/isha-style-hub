// Fisher-Yates - a random-looking .sort(() => Math.random() - 0.5) biases
// toward certain orderings depending on the sort algorithm's comparison
// pattern; this is the actually-uniform way to shuffle.
export function shuffleArray<T>(items: T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

// A random-looking but repeatable rank for `key`: the same seed always gives
// the same order. Sort by it to shuffle a list once per visit and keep that
// order while the page is open, even when the data behind it refreshes.
export function seededRank(seed: string, key: string): number {
  const s = `${seed}:${key}`;
  let h = 2166136261; // FNV-1a
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  // Final mix, so ids that differ only near the end still land far apart.
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

// A new random seed each time the site is loaded (a refresh); the same one
// while the customer moves around inside the shop, so "Load more" and the
// Back button keep the order they had.
export const PAGE_LOAD_SEED = newSeed();

export function newSeed(): string {
  return Math.random().toString(36).slice(2, 10);
}
