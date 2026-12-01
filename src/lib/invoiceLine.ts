// How an invoice / credit note line names the piece: "Lehnga – XS – Black" -
// name, size and colour once each (client corrections Part 2, A10.2, and 24
// Nov 2026) - the website's src/lib/invoiceLine.ts. New lines are written
// that way by supabase/functions/_shared/invoice.ts; lines issued before 18
// Nov 2026 read "Lehnga (XS / Black)" and are shown the new way here.

// Not a letter or digit in any script; plain ASCII if this engine has no
// Unicode property escapes.
const NOT_WORD = (() => {
  try {
    new RegExp('\\p{L}', 'u');
    return '[^\\p{L}\\p{N}]';
  } catch {
    return '[^A-Za-z0-9\\u00C0-\\u024F]';
  }
})();

// "Lehnga – XS" has "XS" as a word of its own; "Lehnga" doesn't have "L".
// Same check as hasWord in supabase/functions/_shared/invoice.ts.
export function hasWord(text: string, word: string): boolean {
  const escaped = word.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return (
    !!escaped &&
    new RegExp(`(^|${NOT_WORD})${escaped}($|${NOT_WORD})`, 'iu').test(text)
  );
}

export function invoiceLineDescription(
  description: string,
  color?: string | null,
): string {
  let text = description;
  // An older line: "Name (XS / Black)" -> "Name – XS – Black".
  const old = description.match(/^(.*\S) \(([^()]+)\)$/);
  if (old) {
    const [, name, variant] = old;
    const parts = variant
      .split('/')
      .map(p => p.trim())
      .filter(p => p && p !== 'Default' && !hasWord(name, p));
    text = [name, ...parts].join(' – ');
  }
  // A part said twice ("Kurta Set – Mustard – L – Mustard", from a name that
  // already had the colour) is shown once.
  const seen = new Set<string>();
  text = text
    .split(' – ')
    .filter(part => {
      const key = part.trim().toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .join(' – ');
  // The colour, if the line doesn't name it yet.
  if (color && !hasWord(text, color)) text = `${text} – ${color}`;
  return text;
}

// The piece's name on an invoice line without its size and colour, which
// then show once under it as "Size XS · Colour Red" (client, 27 Nov 2026,
// website 4420036: size was in the description and again in a Size
// column). The stored description ("Lehnga – XS – Black") is left as
// issued; only the trailing parts that are the line's size or colour go.
export function invoiceLineName(
  description: string,
  size?: string | null,
  color?: string | null,
): string {
  const text = invoiceLineDescription(description);
  const customised = text.indexOf(' - Customised: ');
  const main = customised >= 0 ? text.slice(0, customised) : text;
  const tail = customised >= 0 ? text.slice(customised) : '';
  const options = [size, color]
    .filter((v): v is string => !!v?.trim())
    .map(v => v.trim().toLowerCase());
  const parts = main.split(' – ');
  while (
    parts.length > 1 &&
    options.includes(parts[parts.length - 1].trim().toLowerCase())
  )
    parts.pop();
  return parts.join(' – ') + tail;
}

// A credit note is issued when an invoiced part is cancelled or comes back
// undelivered, or when a return of it completes (the part stays delivered).
export function mayHaveCreditNote(
  vendorOrderStatus: string | null | undefined,
  hasCompletedReturn = false,
): boolean {
  return (
    vendorOrderStatus === 'cancelled' ||
    vendorOrderStatus === 'returned' ||
    hasCompletedReturn
  );
}
