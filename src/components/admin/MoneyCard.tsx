import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { amountTone } from "@/lib/amountTone";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface MoneyLine {
  label: string;
  amount: number;
  // "+" / "-" show how the line goes into the total; "=" is the result.
  op?: "+" | "-" | "=";
  count?: number;
  // Leave the line out when its amount is zero (an optional extra).
  hideIfZero?: boolean;
}

interface MoneyCardProps {
  icon: LucideIcon;
  title: string;
  amount: number;
  sub?: string;
  lines?: MoneyLine[];
  note?: ReactNode;
  tone?: "primary" | "plain" | "earning";
  className?: string;
}

// One money figure with the sum it is made of, line by line, so anyone can
// check it against the records (user, 8 Dec 2026: "proper calculation ke
// sath").
export function MoneyCard({ icon: Icon, title, amount, sub, lines, note, tone = "plain", className }: MoneyCardProps) {
  const shown = (lines ?? []).filter((l) => !(l.hideIfZero && Math.round(l.amount * 100) === 0));
  const amountClass =
    tone === "primary"
      ? amountTone(amount, "text-primary")
      : tone === "earning"
        ? amountTone(amount, "text-green-600 dark:text-green-400")
        : amountTone(amount);
  return (
    <Card className={className}>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium flex items-center gap-2">
          <Icon className="h-4 w-4 text-muted-foreground" />
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        <div>
          <p className={cn("text-2xl font-bold tabular-nums", amountClass)}>{formatMoney(amount)}</p>
          {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
        </div>
        {shown.length > 0 && (
          <ul className="space-y-0.5 text-xs">
            {shown.map((l, i) => (
              <li
                key={`${l.label}-${i}`}
                className={cn(
                  "flex justify-between gap-3",
                  l.op === "=" ? "mt-1 border-t border-border pt-1 font-semibold text-foreground" : "text-muted-foreground",
                )}
              >
                <span>
                  {l.op && <span className="inline-block w-3 font-mono">{l.op}</span>}
                  {l.label}
                  {l.count !== undefined && <span className="text-muted-foreground"> ({l.count})</span>}
                </span>
                <span className={cn("tabular-nums whitespace-nowrap", amountTone(l.amount))}>{formatMoney(l.amount)}</span>
              </li>
            ))}
          </ul>
        )}
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
      </CardContent>
    </Card>
  );
}

export function MoneySection({
  title,
  hint,
  total,
  totalLabel,
  children,
}: {
  title: string;
  hint?: string;
  total?: number;
  totalLabel?: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className="text-lg font-semibold">{title}</h3>
          {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
        </div>
        {total !== undefined && (
          <p className="text-sm text-muted-foreground">
            {totalLabel ?? "Total"}:{" "}
            <span className={cn("font-semibold tabular-nums text-foreground", amountTone(total))}>{formatMoney(total)}</span>
          </p>
        )}
      </div>
      {children}
    </section>
  );
}
