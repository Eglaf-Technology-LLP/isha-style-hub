import { returnWindowAdjective } from "@/hooks/useReturnWindowHours";
import { cn } from "@/lib/utils";

// Under each piece in the checkout's order summary, before paying: its rules
// (client corrections Part 2, A23.2) - "Made to Order", "Not returnable" or
// "24-hour returns", and "COD not available".
// A sold-out size made to order already has its own note (made to order, no
// Cash on Delivery) just above, so only its returns are added here.
// No "ships by" date (client, 9 Dec 2026): customers see only the delivery
// date, shown under the order summary.
export interface LineRules {
  madeToOrder: boolean;
  soldOutMadeToOrder: boolean;
  returnable: boolean;
  returnHours: number;
  codAvailable: boolean;
}

export function CheckoutLineRules({ rules, className }: { rules: LineRules; className?: string }) {
  const parts = [
    !rules.soldOutMadeToOrder && rules.madeToOrder && "Made to Order",
    rules.returnable ? `${returnWindowAdjective(rules.returnHours)} returns` : "Not returnable",
    !rules.codAvailable && !rules.soldOutMadeToOrder && "COD not available",
  ].filter((p): p is string => !!p);

  return <p className={cn("text-[11px] leading-snug text-muted-foreground", className)}>{parts.join(" · ")}</p>;
}
