// Print one element on its own A4 page: opens a window containing just
// that element plus the site's stylesheets, then prints it. Printing a
// dialog in place drags the rest of the page along (and clips the dialog).
//
// fitWideTables: a table wider than the page is printed in bands of columns,
// one under the other, each repeating the identifying columns (keyHeaders,
// e.g. "Boutique", "Order no."), so no column is cut off at the page edge.
// Statement check, 8 Dec 2026: the statement PDF lost everything right of
// GST in the orders table (fees, TCS, TDS, net payout, UTR).
export function printElement(
  el: HTMLElement | null,
  title: string,
  options: { landscape?: boolean; fitWideTables?: boolean; keyHeaders?: string[] } = {},
): void {
  if (!el) return;
  const w = window.open("", "_blank", "width=1000,height=1100");
  if (!w) return;
  const styles = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
    .map((node) => {
      if (node instanceof HTMLLinkElement) return `<link rel="stylesheet" href="${node.href}">`;
      return node.outerHTML;
    })
    .join("\n");
  // The page's printable width: A4 less 12 mm margins on each side.
  const pageWidth = options.landscape ? "273mm" : "186mm";
  const fitStyles = options.fitWideTables
    ? `
  body.print-fit { width: ${pageWidth}; }
  .print-fit th { white-space: normal !important; vertical-align: bottom; }
  .print-fit td:not(.text-right) { white-space: normal !important; }
  .print-fit .overflow-x-auto { overflow: visible !important; }
  .print-band + .print-band { margin-top: 10px; }
  .print-band-note { margin: 0 0 2px; font-size: 10px; color: #555; }`
    : "";
  w.document.open();
  w.document.write(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${title.replace(/</g, "&lt;")}</title>
${styles}
<style>
  @page { size: A4${options.landscape ? " landscape" : ""}; margin: 12mm; }
  html, body { background: #fff !important; color: #000; }
  body { margin: 0; padding: 16px; }
  @media print { body { padding: 0; } }${fitStyles}
</style>
</head>
<body${options.fitWideTables ? ' class="print-fit"' : ""}>${el.outerHTML}</body>
</html>`);
  w.document.close();
  const go = () => {
    if (options.fitWideTables) {
      const probe = w.document.createElement("div");
      probe.style.width = pageWidth;
      w.document.body.appendChild(probe);
      // A little room for print rendering differing from the screen's.
      const max = probe.getBoundingClientRect().width * 0.98;
      probe.remove();
      splitWideTables(w.document.body, max, options.keyHeaders);
    }
    w.focus();
    w.print();
  };
  // Wait for the copied stylesheets before printing.
  if (w.document.readyState === "complete") setTimeout(go, 300);
  else w.addEventListener("load", () => setTimeout(go, 100));
}

// Replace every table wider than maxWidth (px, as laid out) with bands of its
// columns that fit, each with up to two identifying columns (the first of
// keyHeaders found in the table, else its first column) repeated. Tables
// with merged cells are left alone.
export function splitWideTables(root: HTMLElement, maxWidth: number, keyHeaders: string[] = []): void {
  const doc = root.ownerDocument;
  for (const table of Array.from(root.querySelectorAll("table"))) {
    const head = table.tHead?.rows[0];
    if (!head) continue;
    if (Array.from(table.rows).some((r) => Array.from(r.cells).some((c) => c.colSpan > 1))) continue;
    // Its narrowest layout (a full-width table is as wide as the page even
    // when it would fit in far less), and each column's width in it.
    const width = table.style.width;
    table.style.width = "min-content";
    const tooWide = table.getBoundingClientRect().width > maxWidth;
    const cells = Array.from(head.cells);
    const widths = cells.map((c) => c.getBoundingClientRect().width);
    table.style.width = width;
    if (!tooWide) continue;
    const names = cells.map((c) => (c.textContent ?? "").trim());
    let keys = names.map((n, i) => (keyHeaders.includes(n) ? i : -1)).filter((i) => i >= 0).slice(0, 2);
    if (!keys.length) keys = [0];
    const keyWidth = keys.reduce((s, i) => s + widths[i], 0);

    const bands: number[][] = [];
    let band: number[] = [];
    let used = keyWidth;
    cells.forEach((_, i) => {
      if (keys.includes(i)) return;
      if (band.length && used + widths[i] > maxWidth) {
        bands.push(band);
        band = [];
        used = keyWidth;
      }
      band.push(i);
      used += widths[i];
    });
    if (band.length) bands.push(band);
    if (bands.length < 2) continue;

    const wrapper = table.parentElement;
    const anchor = wrapper && wrapper.classList.contains("overflow-x-auto") && wrapper.children.length === 1 ? wrapper : table;
    const out = doc.createDocumentFragment();
    bands.forEach((cols, b) => {
      const keep = new Set([...keys, ...cols]);
      const copy = table.cloneNode(true) as HTMLTableElement;
      for (const row of Array.from(copy.rows)) {
        for (let i = row.cells.length - 1; i >= 0; i--) if (!keep.has(i)) row.deleteCell(i);
      }
      const part = doc.createElement("div");
      part.className = "print-band";
      if (b > 0) {
        const note = doc.createElement("p");
        note.className = "print-band-note";
        note.textContent = `Continued - part ${b + 1} of ${bands.length}`;
        part.appendChild(note);
      }
      part.appendChild(copy);
      out.appendChild(part);
    });
    anchor.replaceWith(out);
  }
}
