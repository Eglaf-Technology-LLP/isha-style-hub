import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Loader2, Landmark, CreditCard, Scale } from "lucide-react";
import { MoneyCard } from "@/components/admin/MoneyCard";
import { useMoneySummary } from "@/hooks/useMoneySummary";
import { useSettlements } from "@/hooks/useSettlements";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/format";
import { RecordDateCells, RecordDateHeads } from "@/components/RecordDates";

interface SettlementLedgerProps {
  isAdmin: boolean;
}

// Razorpay depositing the platform's own collected revenue into the
// platform's own bank account, for finance reconciliation - platform-wide
// by nature (one settlement batches many orders), not vendor payouts.
// Route isn't enabled on this account, so vendor payouts stay exactly the
// separate manual ledger process they already are, untouched by this.
export function SettlementLedger({ isAdmin }: SettlementLedgerProps) {
  const { settlements, loading } = useSettlements(isAdmin);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const totalSettled = settlements.reduce((sum, s) => sum + s.amount, 0);

  return (
    <div className="space-y-6">
      <SettlementCheck isAdmin={isAdmin} totalSettled={totalSettled} count={settlements.length} />


      <Card>
        <div className="p-6 border-b border-border">
          <h3 className="text-lg font-semibold">Settlement Ledger</h3>
          <p className="text-sm text-muted-foreground">
            Razorpay's deposits of collected revenue into the platform's bank account
          </p>
        </div>
        <CardContent className="p-0">
          {settlements.length === 0 ? (
            <div className="text-center py-12">
              <Landmark className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
              <h3 className="text-lg font-medium mb-2">No settlements yet</h3>
              <p className="text-muted-foreground">Bank settlements from Razorpay will appear here</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-12">#</TableHead>
                    <TableHead>Settled On</TableHead>
                    <TableHead>Amount</TableHead>
                    <TableHead>Fees</TableHead>
                    <TableHead>Tax</TableHead>
                    <TableHead>UTR</TableHead>
                    <RecordDateHeads />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {settlements.map((s, idx) => (
                    <TableRow key={s.id}>
                      <TableCell className="text-sm text-muted-foreground">{idx + 1}</TableCell>
                      <TableCell className="text-sm">
                        {formatDate(new Date(s.settled_at))}
                      </TableCell>
                      <TableCell className="font-medium">{formatMoney(s.amount)}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {s.fees != null ? `${formatMoney(s.fees)}` : "—"}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {s.tax != null ? `${formatMoney(s.tax)}` : "—"}
                      </TableCell>
                      <TableCell className="font-mono text-xs">{s.utr || "—"}</TableCell>
                      <RecordDateCells created={s.created_at} updated={s.updated_at} />
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// What Razorpay should have sent to the bank (card payments, less card
// refunds and Razorpay's fees) against what it did send, so a missing or
// extra settlement shows at once (user, 8 Dec 2026).
function SettlementCheck({ isAdmin, totalSettled, count }: { isAdmin: boolean; totalSettled: number; count: number }) {
  const { raw, figures: f } = useMoneySummary(isAdmin);
  const gap = f?.notYetSettled ?? 0;
  return (
    <div className="grid md:grid-cols-3 gap-4">
      {raw && f && (
        <MoneyCard
          icon={CreditCard}
          title="Razorpay should send to the bank"
          amount={f.expectedFromRazorpay}
          lines={[
            { op: "+", label: "Card / UPI charged", amount: raw.card.charged, count: raw.card.charged_n },
            { op: "-", label: "Refunded to card / UPI", amount: raw.card_refunds.done, count: raw.card_refunds.done_n },
            { op: "-", label: "Razorpay fees (kept + refunded payments)", amount: f.razorpayFees },
            { op: "=", label: "To the bank", amount: f.expectedFromRazorpay },
          ]}
        />
      )}
      <MoneyCard icon={Landmark} title="Total settled to bank" tone="primary" amount={totalSettled} sub={`${count} settlement(s)`} />
      {raw && f && (
        <MoneyCard
          icon={Scale}
          title={gap >= 0 ? "Still with Razorpay" : "Settled more than expected"}
          amount={gap}
          lines={[
            { op: "+", label: "Razorpay should send", amount: f.expectedFromRazorpay },
            { op: "-", label: "Settled to bank", amount: totalSettled },
            { op: "=", label: "Difference", amount: gap },
          ]}
          note={
            gap >= 0
              ? "Normal for recent payments: Razorpay settles a few days later."
              : "The bank got more than this site's card payments explain: the Razorpay account has payments from somewhere else (another site or test runs)."
          }
        />
      )}
    </div>
  );
}
