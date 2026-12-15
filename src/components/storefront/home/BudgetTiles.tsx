import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { BUDGETS, budgetHref } from "@/content/storefront";
import { SectionHeading } from "../SectionHeading";

// "Shop by budget" (client, 15 Dec 2026): four boxes, all the same size,
// in the promise band's maroon (#4E1D13) with its jaal pattern. Thin gold
// border plus a second gold frame inside, gold label with a thin gold line
// under it, cream price, and a "SHOP NOW ->" button in every box so it is
// clear the whole box is clickable - keep that button. The label and the
// price each stay on one line: their size follows the box's width (cqi),
// so one column on phones, two on tablets, four from lg up.
export function BudgetTiles() {
  return (
    <section className="py-16 md:py-24">
      <div className="store-container">
        <SectionHeading eyebrow="Shop by budget" title="Something for" accent="every budget" align="center" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-4">
          {BUDGETS.map((b) => (
            <Link
              key={b.label}
              to={budgetHref(b)}
              className="group relative flex h-full flex-col items-start border border-gold/70 bg-maroon-deep px-6 py-8 text-ivory shadow-[0_14px_32px_-14px_hsl(var(--maroon-deep)/0.55)] pattern-jaal-dark transition-[transform,box-shadow] duration-300 [container-type:inline-size] hover:-translate-y-1 hover:shadow-[0_22px_40px_-16px_hsl(var(--maroon-deep)/0.7)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:transition-none motion-reduce:hover:translate-y-0 md:py-9"
            >
              {/* Second, inner gold frame. */}
              <span
                aria-hidden
                className="pointer-events-none absolute inset-1.5 border border-gold/50 transition-colors duration-300 group-hover:border-gold/80"
              />
              <span className="whitespace-nowrap font-sans text-[length:clamp(9px,6.6cqi,11px)] font-medium uppercase tracking-[0.24em] text-gold">
                {b.note}
              </span>
              <span aria-hidden className="mt-3 h-px w-10 bg-gold/80" />
              <span className="mt-4 whitespace-nowrap font-serif text-[length:clamp(1rem,10.4cqi,1.875rem)] leading-tight">
                {b.label}
              </span>
              <span className="mt-7 inline-flex h-10 items-center gap-2.5 bg-gold-light px-5 text-[11px] font-medium uppercase tracking-[0.22em] text-maroon-deep transition-colors duration-300 group-hover:bg-ivory">
                Shop now
                <ArrowRight className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-1" />
              </span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
