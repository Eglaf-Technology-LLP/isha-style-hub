// How an invoice / challan line names the piece: "Lehnga – XS – Black",
// then its size and colour once under it. Same as src/lib/invoiceLine.ts
// (the screens) - keep the two in step.

// "Lehnga – XS" has "XS" as a word of its own; "Lehnga" doesn't have "L".
function hasWord(text: string, word: string): boolean {
  const escaped = word.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return !!escaped && new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}($|[^\\p{L}\\p{N}])`, "iu").test(text);
}

function invoiceLineDescription(description: string, color?: string | null): string {
  let text = description;
  // An older line: "Name (XS / Black)" -> "Name – XS – Black".
  const old = description.match(/^(.*\S) \(([^()]+)\)$/);
  if (old) {
    const [, name, variant] = old;
    const parts = variant
      .split("/")
      .map((p) => p.trim())
      .filter((p) => p && p !== "Default" && !hasWord(name, p));
    text = [name, ...parts].join(" – ");
  }
  // A part said twice ("Kurta Set – Mustard – L – Mustard") is shown once.
  const seen = new Set<string>();
  text = text
    .split(" – ")
    .filter((part) => {
      const key = part.trim().toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .join(" – ");
  if (color && !hasWord(text, color)) text = `${text} – ${color}`;
  return text;
}

// The piece's name without the trailing parts that are the line's size or
// colour (they show once under it as "Size XS · Colour Red").
export function invoiceLineName(description: string, size?: string | null, color?: string | null): string {
  const text = invoiceLineDescription(description);
  const customised = text.indexOf(" - Customised: ");
  const main = customised >= 0 ? text.slice(0, customised) : text;
  const tail = customised >= 0 ? text.slice(customised) : "";
  const options = [size, color].filter((v): v is string => !!v?.trim()).map((v) => v.trim().toLowerCase());
  const parts = main.split(" – ");
  while (parts.length > 1 && options.includes(parts[parts.length - 1].trim().toLowerCase())) parts.pop();
  return parts.join(" – ") + tail;
}
