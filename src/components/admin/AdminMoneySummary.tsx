import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  CreditCard,
  HandCoins,
  Landmark,
  Loader2,
  Percent,
  PiggyBank,
  Receipt,
  RotateCcw,
  Scale,
  Store,
  Truck,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MoneyCard, MoneySection, type MoneyLine } from "@/components/admin/MoneyCard";
import { useMoneySummary } from "@/hooks/useMoneySummary";
import { amountTone } from "@/lib/amountTone";
import { formatMoney } from "@/lib/format";
import { SHIPMENT_TYPE_LABEL } from "@/lib/moneySummary";
import { cn } from "@/lib/utils";

// Admin > Payments: where every rupee came from, went back, was spent and
// whose it is - each card shows its sum, and the money check at the end
// proves the lot adds up (user, 8 Dec 2026).
export function AdminMoneySummary({ isAdmin }: { isAdmin: boolean }) {
  const { raw, figures: f, loading, error, refetch } = useMoneySummary(isAdmin);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }
  if (!raw || !f) {
    return (
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 py-6 text-sm">
          <span className="flex items-center gap-2 text-destructive">
            <AlertTriangle className="h-4 w-4" /> Couldn't load the money figures{error ? `: ${error}` : ""}.
          </span>
          <Button variant="outline" size="sm" onClick={refetch}>
            Try again
          </Button>
        </CardContent>
      </Card>
    );
  }

  const { card, card_refunds, wallet, cod, bank_refunds, refund_charge, courier, boutiques: b, payouts, customer } = raw;

  const boutiqueLines: MoneyLine[] = [
    { op: "+", label: "Sales (incl. GST)", amount: b.sales },
    { op: "+", label: "Delivery charge to boutiques", amount: b.shipping_credit, hideIfZero: true },
    { op: "-", label: "Commission", amount: b.commission },
    { op: "-", label: "Technology fee", amount: b.tech_fee },
    { op: "-", label: "Courier & logistics", amount: b.logistics_fee },
    { op: "-", label: "GST on commission, technology fee & courier", amount: b.fee_gst },
    { op: "-", label: "Payment processing fee", amount: b.gateway_fee },
    { op: "-", label: "GST on payment processing fee", amount: b.gateway_fee_gst, hideIfZero: true },
    { op: "-", label: "Courier charge", amount: b.courier_charge, hideIfZero: true },
    { op: "-", label: "COD handling", amount: b.cod_handling, hideIfZero: true },
    { op: "-", label: "GST TCS", amount: b.tcs },
    { op: "-", label: "Income-tax TDS", amount: b.tds },
    { op: "-", label: "Taken back by Razorpay", amount: b.reversed, hideIfZero: true },
    { op: "=", label: "Boutiques earn", amount: b.net },
  ];

  return (
    <div className="space-y-8">
      <MoneySection
        title="Money in from customers"
        hint="Every payment since the start, by how the customer paid"
        total={f.totalPaid}
        totalLabel="Paid by customers (before refunds)"
      >
        <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-4">
          <MoneyCard
            icon={CreditCard}
            title="Card / UPI (Razorpay)"
            tone="primary"
            amount={card.charged}
            sub={`${card.charged_n} payments charged`}
            lines={[
              { op: "+", label: "Charged", amount: card.charged, count: card.charged_n },
              { op: "-", label: "Refunded to card / UPI", amount: card_refunds.done, count: card_refunds.done_n },
              { op: "=", label: "Kept", amount: f.cardKept },
            ]}
            note={
              card.failed_n > 0
                ? `${card.failed_n} failed payment(s) of ${formatMoney(card.failed)} were never charged.`
                : undefined
            }
          />
          <MoneyCard
            icon={Wallet}
            title="AllBoutiqs wallet"
            tone="primary"
            amount={f.walletUsed}
            sub={`Used on ${wallet.used_n} order(s), fully or with a card`}
            lines={[
              { op: "+", label: "Used at checkout", amount: wallet.used },
              { op: "-", label: "Given back (checkout not paid)", amount: wallet.released, hideIfZero: true },
              { op: "=", label: "Wallet money spent", amount: f.walletUsed },
            ]}
            note="Wallet money is credit from earlier refunds, not new money."
          />
          <MoneyCard
            icon={Banknote}
            title="Cash on Delivery"
            tone="primary"
            amount={cod.collected}
            sub={`${cod.collected_n} order(s): cash received from the courier`}
            lines={[
              { label: "Delivered, cash still with the courier", amount: cod.with_courier, count: cod.with_courier_n },
              { label: "Not delivered yet", amount: cod.on_way, count: cod.on_way_n },
              { op: "=", label: "Still to collect", amount: f.codToCollect },
            ]}
            note={
              cod.cancelled_n > 0
                ? `${cod.cancelled_n} cancelled COD order(s) of ${formatMoney(cod.cancelled)}: nothing to collect.`
                : undefined
            }
          />
          <MoneyCard
            icon={HandCoins}
            title="Paid by customers"
            tone="primary"
            amount={f.totalPaid}
            lines={[
              { op: "+", label: "Card / UPI charged", amount: card.charged },
              { op: "+", label: "Wallet money spent", amount: f.walletUsed },
              { op: "+", label: "Cash on Delivery collected", amount: cod.collected },
              { op: "=", label: "Paid by customers", amount: f.totalPaid },
            ]}
            note="Before refunds - see below."
          />
        </div>
      </MoneySection>

      <MoneySection
        title="Refunds to customers"
        hint="Money that went back, by where it went"
        total={f.totalRefunded}
        totalLabel="Refunded"
      >
        <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-4">
          <MoneyCard
            icon={RotateCcw}
            title="To card / UPI"
            amount={card_refunds.done}
            sub={`${card_refunds.done_n} refund(s) done by Razorpay`}
            lines={[
              { label: "On the way (Razorpay processing)", amount: card_refunds.open, count: card_refunds.open_n, hideIfZero: true },
              { label: "Failed", amount: card_refunds.failed, count: card_refunds.failed_n, hideIfZero: true },
            ]}
          />
          <MoneyCard
            icon={Wallet}
            title="To the AllBoutiqs wallet"
            amount={f.walletRefunded}
            lines={[
              { op: "+", label: "Cancelled orders", amount: wallet.cancel_refund, count: wallet.cancel_refund_n },
              { op: "+", label: "Returns", amount: wallet.return_refund, count: wallet.return_refund_n },
              { op: "=", label: "Into the wallet", amount: f.walletRefunded },
            ]}
          />
          <MoneyCard
            icon={Landmark}
            title="By bank transfer (Cash on Delivery)"
            amount={bank_refunds.done}
            sub={`${bank_refunds.done_n} transfer(s) done by hand`}
            lines={[{ label: "Waiting to be sent", amount: bank_refunds.open, count: bank_refunds.open_n, hideIfZero: true }]}
            note="Sent less the refund charge (see AllBoutiqs earnings)."
          />
          <MoneyCard
            icon={PiggyBank}
            title="Customers' wallet balance"
            amount={wallet.balance}
            lines={[
              { op: "+", label: "Refunds into the wallet", amount: f.walletRefunded },
              { op: "+", label: "Admin adjustments", amount: wallet.adjustment, count: wallet.adjustment_n, hideIfZero: true },
              { op: "+", label: "Given back (checkout not paid)", amount: wallet.released, hideIfZero: true },
              { op: "-", label: "Used at checkout", amount: wallet.used },
              { op: "=", label: "Still in customers' wallets", amount: wallet.balance },
            ]}
            note="AllBoutiqs owes this to customers as store credit."
          />
        </div>
      </MoneySection>

      <MoneySection
        title="Charges AllBoutiqs paid"
        hint="Payment gateway, courier and payout transfer fees"
        total={f.totalCharges}
        totalLabel="Charges"
      >
        <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-4">
          <MoneyCard
            icon={Percent}
            title="Razorpay fee: payments kept"
            amount={card.fee_kept}
            sub={`On ${card.fee_kept_n} payment(s)`}
            lines={[{ label: "GST included in it", amount: card.fee_kept_gst }]}
          />
          <MoneyCard
            icon={Percent}
            title="Razorpay fee: payments refunded"
            amount={card.fee_refunded}
            sub={`On ${card.fee_refunded_n} refunded payment(s)`}
            lines={[{ label: "GST included in it", amount: card.fee_refunded_gst }]}
            note={
              <>
                Razorpay doesn't give its fee back when a payment is refunded: this money is lost.
                {card.fee_missing_n > 0 && ` ${card.fee_missing_n} charged payment(s) have no fee recorded yet.`}
              </>
            }
          />
          <MoneyCard
            icon={Truck}
            title="Courier (Shiprocket)"
            amount={f.courierTotal}
            sub={`${courier.n} shipment(s)`}
            lines={[
              ...courier.by_type.map((t) => ({
                op: "+" as const,
                label: SHIPMENT_TYPE_LABEL[t.type] ?? t.type,
                amount: t.cost,
                count: t.n,
              })),
              { op: "+", label: "COD charge", amount: courier.cod_charge, hideIfZero: true },
              { op: "=", label: "Courier total", amount: f.courierTotal },
            ]}
          />
          <MoneyCard
            icon={Landmark}
            title="Payout transfer fees (RazorpayX)"
            amount={f.transferFees}
            lines={[
              { op: "+", label: "Fee", amount: payouts.transfer_fees },
              { op: "+", label: "GST on it", amount: payouts.transfer_fees_gst },
            ]}
          />
        </div>
      </MoneySection>

      <MoneySection title="Boutiques" hint="What boutiques earn on their orders and what has been paid to them" total={b.net} totalLabel="Boutiques earn">
        <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-4">
          <MoneyCard
            icon={Store}
            title="Boutiques earn (net payable)"
            amount={b.net}
            sub={`${b.parts_n} boutique order(s)`}
            lines={boutiqueLines}
          />
          <MoneyCard
            icon={CheckCircle2}
            title="Paid to boutiques"
            tone="earning"
            amount={f.paidToBoutiques}
            lines={[
              { op: "+", label: "Bank transfers", amount: payouts.paid, count: payouts.paid_n },
              { op: "+", label: "Razorpay Route", amount: b.route_paid, count: b.route_paid_n, hideIfZero: true },
            ]}
          />
          <MoneyCard
            icon={Loader2}
            title="Being transferred"
            amount={payouts.in_transfer}
            sub={`${payouts.in_transfer_n} payout(s) sent, not yet confirmed`}
          />
          <MoneyCard
            icon={HandCoins}
            title="Still to pay boutiques"
            amount={f.stillToPay}
            lines={[
              { op: "+", label: "Orders not delivered yet", amount: b.not_delivered, count: b.not_delivered_n },
              { op: "+", label: "Delivered, waiting for payout", amount: b.delivered_unpaid, count: b.delivered_unpaid_n },
              { op: "+", label: "Owed by boutiques (cancelled / returned after dispatch)", amount: b.owed, count: b.owed_n, hideIfZero: true },
              { op: "=", label: "Still to pay", amount: f.stillToPay },
            ]}
            note="A minus amount is a charge taken off the boutique's next payout."
          />
        </div>
      </MoneySection>

      <MoneySection title="AllBoutiqs earnings" total={f.netEarning} totalLabel="Net earning">
        <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-4">
          <MoneyCard
            icon={Receipt}
            title="Fees from boutiques"
            amount={f.feesFromBoutiques}
            sub="Before GST"
            lines={[
              { op: "+", label: "Commission", amount: b.commission },
              { op: "+", label: "Technology fee", amount: b.tech_fee },
              { op: "+", label: "Courier & logistics", amount: b.logistics_fee },
              { op: "+", label: "Payment processing fee", amount: b.gateway_fee },
              { op: "+", label: "Courier charge", amount: b.courier_charge, hideIfZero: true },
              { op: "+", label: "COD handling", amount: b.cod_handling, hideIfZero: true },
              { op: "=", label: "Fees", amount: f.feesFromBoutiques },
            ]}
          />
          <MoneyCard
            icon={HandCoins}
            title="Charges paid by customers"
            amount={f.customerCharges}
            lines={[
              { op: "+", label: "Delivery charges", amount: b.shipping_kept },
              { op: "+", label: "COD charge (before GST)", amount: customer.cod_charge, count: customer.cod_charge_n },
              { op: "+", label: "Refund & cancellation charges (before GST)", amount: refund_charge.fee, count: refund_charge.n },
              { op: "=", label: "Charges", amount: f.customerCharges },
            ]}
          />
          <MoneyCard
            icon={Scale}
            title="Net earning"
            tone="earning"
            amount={f.netEarning}
            lines={[
              { op: "+", label: "Fees from boutiques", amount: f.feesFromBoutiques },
              { op: "+", label: "Charges paid by customers", amount: f.customerCharges },
              { op: "-", label: "Razorpay fees (kept + refunded payments)", amount: f.razorpayFees },
              { op: "-", label: "Courier (Shiprocket)", amount: f.courierTotal },
              { op: "-", label: "Payout transfer fees", amount: f.transferFees },
              { op: "=", label: "Net earning", amount: f.netEarning },
            ]}
          />
          <MoneyCard
            icon={Landmark}
            title="Taxes held for the government"
            amount={f.taxesHeld}
            lines={[
              { op: "+", label: "GST on commission, technology fee & courier", amount: b.fee_gst },
              { op: "+", label: "GST on payment processing fee", amount: b.gateway_fee_gst, hideIfZero: true },
              { op: "+", label: "GST on COD charges", amount: customer.cod_charge_gst, hideIfZero: true },
              { op: "+", label: "GST on refund & cancellation charges", amount: refund_charge.gst, hideIfZero: true },
              { op: "+", label: "GST TCS", amount: b.tcs },
              { op: "+", label: "Income-tax TDS", amount: b.tds },
              { op: "=", label: "To deposit", amount: f.taxesHeld },
            ]}
            note="Collected for the government: not AllBoutiqs' money."
          />
        </div>
      </MoneySection>

      <MoneyCheck f={f} raw={raw} />
    </div>
  );
}

function MoneyCheck({
  f,
  raw,
}: {
  f: NonNullable<ReturnType<typeof useMoneySummary>["figures"]>;
  raw: NonNullable<ReturnType<typeof useMoneySummary>["raw"]>;
}) {
  const balanced = Math.round(f.difference * 100) === 0;
  const rows = (lines: [string, string, number][]) => (
    <ul className="space-y-1 text-sm">
      {lines.map(([op, label, amount]) => (
        <li
          key={label}
          className={cn("flex justify-between gap-3", op === "=" && "border-t border-border pt-1 font-semibold")}
        >
          <span>
            <span className="inline-block w-4 font-mono text-muted-foreground">{op}</span>
            {label}
          </span>
          <span className={cn("tabular-nums", amountTone(amount))}>{formatMoney(amount)}</span>
        </li>
      ))}
    </ul>
  );
  return (
    <Card className={cn(balanced ? "border-green-600/40" : "border-red-600/50")}>
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center gap-2">
          <Scale className="h-4 w-4" /> Money check
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          Everything that came in (or is still to come) belongs to someone: the boutiques, the customers, the government
          or AllBoutiqs. The two sides must be equal.
        </p>
      </CardHeader>
      <CardContent className="grid gap-6 md:grid-cols-2">
        <div>
          <p className="mb-2 text-sm font-medium">Money in</p>
          {rows([
            ["+", "Card / UPI kept (after card refunds)", f.cardKept],
            ["+", "Cash on Delivery collected", raw.cod.collected],
            ["-", "Bank transfer refunds", raw.bank_refunds.done],
            ["+", "Cash on Delivery still to collect", f.codToCollect],
            ["=", "Money in", f.moneyIn],
          ])}
        </div>
        <div>
          <p className="mb-2 text-sm font-medium">Whose money it is</p>
          {rows([
            ["+", "Boutiques (paid or still to pay)", raw.boutiques.net],
            ["+", "Customers: wallet balance", raw.wallet.balance],
            ["+", "Customers: card refunds on the way", raw.card_refunds.open],
            ["+", "Government: taxes held", f.taxesHeld],
            ["+", "AllBoutiqs: fees from boutiques", f.feesFromBoutiques],
            ["+", "AllBoutiqs: charges paid by customers", f.customerCharges],
            ["=", "Total", f.belongs],
          ])}
        </div>
        <div
          className={cn(
            "md:col-span-2 flex items-start gap-2 rounded-lg border p-3 text-sm",
            balanced ? "border-green-600/30 bg-green-50 dark:bg-green-950/30" : "border-red-600/30 bg-red-50 dark:bg-red-950/30",
          )}
        >
          {balanced ? (
            <>
              <CheckCircle2 className="h-4 w-4 mt-0.5 text-green-600" />
              <span>Difference {formatMoney(0)}: every rupee is accounted for.</span>
            </>
          ) : (
            <>
              <AlertTriangle className="h-4 w-4 mt-0.5 text-red-600" />
              <span>
                Difference <strong className="tabular-nums">{formatMoney(f.difference)}</strong>: this much isn't explained by
                the records above. Look for a refund or payment recorded by hand, or a failed card refund that was never
                sent again.
              </span>
            </>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
