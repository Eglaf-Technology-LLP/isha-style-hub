import { AlertTriangle, Banknote, CalendarClock, CheckCircle2, Clock, FileText, Hourglass, Landmark, Loader2, Truck, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PayoutBreakdownDialog } from "@/components/PayoutBreakdownDialog";
import { openPayoutProof } from "@/lib/payoutProof";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useVendorPayoutHistory, VendorPayout } from "@/hooks/useVendorPayoutHistory";
import { formatPayoutDate, todayIst } from "@/lib/payoutDates";
import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/dates";
import { payoutWeekOrders } from "@/lib/statement";
import { formatMoney, orderRef } from "@/lib/format";
import { notDeliveredParts, notYetPaidOut, owedParts } from "@/lib/vendorMoney";
import { RecordDateCells, RecordDateHeads } from "@/components/RecordDates";

interface PayoutOrder {
  id: string;
  order_id: string;
  net_payable: number;
  status: string;
  delivered_at: string | null;
  payout_eligible_on: string | null;
  payout_id: string | null;
  rzp_transfer_status: string | null;
  rzp_transfer_amount: number | null;
  rzp_transfer_error: string | null;
  rzp_released_at: string | null;
  rzp_settled_at: string | null;
  rzp_settlement_utr: string | null;
  payment_method?: string;
  payment_status?: string;
  cod_received_at?: string | null;
  logistics_kept?: boolean | null;
  created_at?: string | null;
  updated_at?: string | null;
}

interface VendorPayoutStagesProps {
  vendorId: string;
  orders: PayoutOrder[];
  hasPayoutAccount: boolean;
  accountStatus: string;
  // Payouts > Overview: the money summary and the orders still to be paid.
  // Payouts > Payout history: what has been sent to the bank.
  view: "overview" | "history";
  // Opens Payouts > Bank details (from the "bank details needed" warning).
  onOpenBankDetails?: () => void;
}

// Every amount on the seller dashboard has paise (Part 8, 6).
const rupees = (n: number) => formatMoney(n);
const sum = (rows: { net_payable: number }[]) => rows.reduce((s, r) => s + Number(r.net_payable || 0), 0);

// How the stages add up: what is not yet sent to the bank, and the
// boutique's total earnings (= Net Payable in the Earnings Breakdown).
function MoneyTotals({
  notDelivered,
  waiting,
  queued,
  owed,
  owedCount,
  notYetSent,
  transferring,
  paid,
}: {
  notDelivered: number;
  waiting: number;
  queued: number;
  owed: number;
  owedCount: number;
  notYetSent: number;
  transferring: number;
  paid: number;
}) {
  const line = (op: string, label: string, amount: number, strong = false) => (
    <li className={cn("flex justify-between gap-3", strong && "border-t border-border pt-1 font-semibold text-foreground")}>
      <span>
        <span className="inline-block w-4 font-mono">{op}</span>
        {label}
      </span>
      <span className={cn("tabular-nums", amount < 0 && "text-red-600 dark:text-red-400")}>{rupees(amount)}</span>
    </li>
  );
  const total = Math.round((notYetSent + transferring + paid) * 100) / 100;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <ul className="space-y-1 rounded-lg border border-border p-3 text-sm text-muted-foreground">
        {line("+", "Orders not delivered yet", notDelivered)}
        {line("+", "Waiting for return window / COD cash", waiting)}
        {line("+", "In queue for bank transfer", queued)}
        {owedCount > 0 &&
          line("-", `Courier & logistics charges on ${owedCount} cancelled / returned order(s)`, Math.abs(owed))}
        {line("=", "Not yet sent to your bank", notYetSent, true)}
      </ul>
      <ul className="space-y-1 rounded-lg border border-border p-3 text-sm text-muted-foreground">
        {line("+", "Not yet sent to your bank", notYetSent)}
        {line("+", "Being transferred to your bank", transferring)}
        {line("+", "Paid to your bank", paid)}
        {line("=", "Your total earnings (Net Payable)", total, true)}
      </ul>
      {owedCount > 0 && (
        <p className="md:col-span-2 text-xs text-muted-foreground">
          An order cancelled or returned after it left your boutique keeps its courier &amp; logistics charge: it is
          taken off your next payout.
        </p>
      )}
    </div>
  );
}

function Stage({
  icon: Icon,
  label,
  amount,
  hint,
  tone,
}: {
  icon: typeof Clock;
  label: string;
  amount: number;
  hint: string;
  tone: "muted" | "amber" | "blue" | "green";
}) {
  const tones = {
    muted: "text-muted-foreground bg-muted",
    amber: "text-amber-700 bg-amber-100",
    blue: "text-blue-700 bg-blue-100",
    green: "text-emerald-700 bg-emerald-100",
  };
  return (
    <div className="rounded-lg border border-border p-4">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <span className={cn("rounded-full p-1.5", tones[tone])}>
          <Icon className="h-3.5 w-3.5" />
        </span>
        {label}
      </div>
      <p className="mt-2 text-2xl font-semibold tabular-nums">{rupees(amount)}</p>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

function TransferStatus({ p }: { p: VendorPayout }) {
  if (p.status === "paid") {
    return (
      <div>
        <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100">
          <CheckCircle2 className="h-3 w-3 mr-1" /> Paid
        </Badge>
        <div className="text-xs text-muted-foreground mt-1">
          {p.paid_at ? `Sent ${formatDate(new Date(p.paid_at))}` : ""}
          {p.payment_reference ? ` · UTR ${p.payment_reference}` : ""}
        </div>
      </div>
    );
  }
  if (p.status === "failed") {
    return (
      <div>
        <Badge variant="destructive">
          <XCircle className="h-3 w-3 mr-1" /> Declined by bank
        </Badge>
        <div className="text-xs text-destructive mt-1 max-w-[260px]">
          {p.failure_reason} - amount returned to your queue
        </div>
      </div>
    );
  }
  return (
    <Badge className="bg-blue-100 text-blue-800 hover:bg-blue-100">
      <Loader2 className="h-3 w-3 mr-1" /> Being transferred
    </Badge>
  );
}

export function VendorPayoutStages({
  vendorId,
  orders,
  hasPayoutAccount,
  accountStatus,
  view,
  onOpenBankDetails,
}: VendorPayoutStagesProps) {
  const { payouts, loading } = useVendorPayoutHistory(vendorId);
  const today = todayIst();
  const showProof = async (path: string) => {
    const problem = await openPayoutProof(path);
    if (problem) toast.error(problem);
  };

  const routeSent = (o: PayoutOrder) => o.rzp_transfer_status === "released";
  const unpaid = orders.filter(
    (o) => o.status === "delivered" && !o.payout_id && !routeSent(o) && o.rzp_transfer_status !== "reversed",
  );
  // On the way to the customer, and charges owed on parts cancelled /
  // returned after dispatch (taken off the next payout).
  const notDelivered = notDeliveredParts(orders);
  const owed = owedParts(orders);
  const sentViaRazorpay = orders
    .filter(routeSent)
    .sort((a, b) => ((a.rzp_released_at ?? "") < (b.rzp_released_at ?? "") ? 1 : -1));
  const routeAmount = (o: PayoutOrder) => Number(o.rzp_transfer_amount ?? o.net_payable);
  const routeProcessing = sentViaRazorpay.filter((o) => !o.rzp_settled_at);
  const routeCredited = sentViaRazorpay.filter((o) => o.rzp_settled_at);
  // Cash on delivery: nothing to pay until Shiprocket sends the cash on.
  const codWaiting = (o: PayoutOrder) => o.payment_method === "cod" && !o.cod_received_at && o.payment_status !== "paid";
  // No date yet = the delivery is still being confirmed: waiting too.
  const inWindow = unpaid
    .filter((o) => !o.payout_eligible_on || o.payout_eligible_on > today || codWaiting(o))
    .sort((a, b) => ((a.payout_eligible_on ?? "9999") < (b.payout_eligible_on ?? "9999") ? -1 : 1));
  const queued = unpaid
    .filter((o) => !!o.payout_eligible_on && o.payout_eligible_on <= today && !codWaiting(o))
    .sort((a, b) => (a.payout_eligible_on! < b.payout_eligible_on! ? -1 : 1));
  const processing = payouts.filter((p) => p.status === "pending" || p.status === "processing");
  const credited = payouts.filter((p) => p.status === "paid");
  const lastDecline = payouts.find((p) => p.status === "failed");

  const blocked = !hasPayoutAccount || accountStatus === "not_setup"
    ? "missing"
    : accountStatus === "needs_update"
      ? "declined"
      : null;

  if (view === "history") {
    return (
      <div className="space-y-6">
        {sentViaRazorpay.length > 0 && <RazorpaySent orders={sentViaRazorpay} amount={routeAmount} />}
        <BankTransfers payouts={payouts} loading={loading} onShowProof={showProof} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Landmark className="h-5 w-5" /> Your money
          </CardTitle>
          <div className="space-y-1.5 text-sm text-muted-foreground">
            <p>Payouts are made every Wednesday.</p>
            <p>An order is ready for payout after delivery, once its 24-hour window has closed:</p>
            <ul className="list-disc space-y-0.5 pl-5">
              <li>Returnable product – 24-hour return and complaint window.</li>
              <li>Non-returnable product – 24-hour complaint window.</li>
              <li>Cash on Delivery order – also after the courier has sent the cash to AllBoutiqs.</li>
            </ul>
            <p>Orders ready by Tuesday 11:59 PM are paid on Wednesday, after commission, fees and taxes.</p>
            <p>You get an email at every step.</p>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <Stage icon={Truck} tone="muted" label="Orders not delivered yet" amount={sum(notDelivered)} hint={`${notDelivered.length} order(s)`} />
            <Stage icon={Hourglass} tone="muted" label="Waiting for return window / COD cash" amount={sum(inWindow)} hint={`${inWindow.length} order(s)`} />
            <Stage icon={Clock} tone="amber" label="In queue for bank transfer" amount={sum(queued)} hint={`${queued.length} order(s)`} />
            <Stage
              icon={Loader2}
              tone="blue"
              label="Being transferred to your bank"
              amount={
                processing.reduce((s, p) => s + Number(p.net_payable), 0) +
                routeProcessing.reduce((s, o) => s + routeAmount(o), 0)
              }
              hint={`${processing.length + routeProcessing.length} payout(s) this week`}
            />
            <Stage
              icon={CheckCircle2}
              tone="green"
              label="Paid to your bank"
              amount={
                credited.reduce((s, p) => s + Number(p.net_payable), 0) + routeCredited.reduce((s, o) => s + routeAmount(o), 0)
              }
              hint={`${credited.length + routeCredited.length} payout(s) so far`}
            />
          </div>

          <MoneyTotals
            notDelivered={sum(notDelivered)}
            waiting={sum(inWindow)}
            queued={sum(queued)}
            owed={sum(owed)}
            owedCount={owed.length}
            notYetSent={notYetPaidOut(orders)}
            transferring={
              processing.reduce((s, p) => s + Number(p.net_payable), 0) +
              routeProcessing.reduce((s, o) => s + routeAmount(o), 0)
            }
            paid={credited.reduce((s, p) => s + Number(p.net_payable), 0) + routeCredited.reduce((s, o) => s + routeAmount(o), 0)}
          />

          {blocked && (queued.length > 0 || inWindow.length > 0) && (
            <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm">
              <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-destructive" />
              <div className="space-y-2">
                <p>
                  {blocked === "missing" ? (
                    <>
                      <strong>{rupees(sum(queued) + sum(inWindow))}</strong> is coming to you, but your payout account
                      isn't set up. Add your bank details - until then, ready money waits safely in your queue.
                    </>
                  ) : (
                    <>
                      Your bank declined our last transfer
                      {lastDecline?.failure_reason ? ` (${lastDecline.failure_reason})` : ""}. Please check and update
                      your bank details - the money is back in your queue and goes out in the next transfer after that.
                    </>
                  )}
                </p>
                {onOpenBankDetails && (
                  <Button size="sm" variant="outline" className="bg-background" onClick={onOpenBankDetails}>
                    {blocked === "missing" ? "Add bank details" : "Update bank details"}
                  </Button>
                )}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Hourglass className="h-4 w-4" /> Delivered - waiting for the return window or COD cash
          </CardTitle>
        </CardHeader>
        <CardContent>
          {inWindow.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing waiting right now.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Order</TableHead>
                    <TableHead>Delivered</TableHead>
                    <TableHead>Amount</TableHead>
                    <TableHead>Joins the queue on</TableHead>
                    <RecordDateHeads />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {inWindow.map((o) => (
                    <TableRow key={o.id} data-focus-id={o.id}>
                      <TableCell className="font-mono text-sm">{orderRef(o.order_id)}</TableCell>
                      <TableCell className="text-sm">
                        {o.delivered_at ? formatDate(new Date(o.delivered_at)) : "—"}
                      </TableCell>
                      <TableCell className="font-medium tabular-nums">{rupees(Number(o.net_payable))}</TableCell>
                      <TableCell>
                        {codWaiting(o) ? (
                          <Badge variant="outline" className="gap-1">
                            <Banknote className="h-3 w-3" /> After the COD cash reaches AllBoutiqs
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="gap-1">
                            <CalendarClock className="h-3 w-3" />{" "}
                            {o.payout_eligible_on ? formatPayoutDate(o.payout_eligible_on) : "Once the delivery is confirmed"}
                          </Badge>
                        )}
                      </TableCell>
                      <RecordDateCells created={o.created_at} updated={o.updated_at} />
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Clock className="h-4 w-4" /> In queue for your next bank transfer
          </CardTitle>
        </CardHeader>
        <CardContent>
          {queued.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing in the queue right now.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Order</TableHead>
                    <TableHead>Ready since</TableHead>
                    <TableHead>Amount</TableHead>
                    <TableHead>Status</TableHead>
                    <RecordDateHeads />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {queued.map((o) => (
                    <TableRow key={o.id} data-focus-id={o.id}>
                      <TableCell className="font-mono text-sm">{orderRef(o.order_id)}</TableCell>
                      <TableCell className="text-sm">{formatPayoutDate(o.payout_eligible_on!)}</TableCell>
                      <TableCell className="font-medium tabular-nums">{rupees(Number(o.net_payable))}</TableCell>
                      <TableCell>
                        {blocked ? (
                          <Badge variant="destructive">Waiting for bank details</Badge>
                        ) : o.rzp_transfer_error ? (
                          <div>
                            <Badge variant="destructive">Retrying</Badge>
                            <div className="text-xs text-destructive mt-1 max-w-[240px]">{o.rzp_transfer_error}</div>
                          </div>
                        ) : (
                          <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100">Paid on the next Wednesday</Badge>
                        )}
                      </TableCell>
                      <RecordDateCells created={o.created_at} updated={o.updated_at} />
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

// Orders Razorpay Route sent straight to the boutique's bank (paused rail;
// shown only when there are any).
function RazorpaySent({ orders, amount }: { orders: PayoutOrder[]; amount: (o: PayoutOrder) => number }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <CheckCircle2 className="h-4 w-4" /> Sent to your bank (Razorpay)
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          Razorpay usually credits your bank within 2 working days of sending. "Credited" shows the bank reference (UTR).
        </p>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Order</TableHead>
                <TableHead>Sent</TableHead>
                <TableHead>Amount</TableHead>
                <TableHead>Status</TableHead>
                <RecordDateHeads />
              </TableRow>
            </TableHeader>
            <TableBody>
              {orders.map((o) => (
                <TableRow key={o.id} data-focus-id={o.id}>
                  <TableCell className="font-mono text-sm">{orderRef(o.order_id)}</TableCell>
                  <TableCell className="text-sm">{o.rzp_released_at ? formatDate(new Date(o.rzp_released_at)) : "—"}</TableCell>
                  <TableCell className="font-medium tabular-nums">{rupees(amount(o))}</TableCell>
                  <TableCell>
                    {o.rzp_settled_at ? (
                      <div>
                        <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100">
                          <CheckCircle2 className="h-3 w-3 mr-1" /> Credited
                        </Badge>
                        <div className="text-xs text-muted-foreground mt-1">
                          {formatDate(new Date(o.rzp_settled_at))}
                          {o.rzp_settlement_utr ? ` · UTR ${o.rzp_settlement_utr}` : ""}
                        </div>
                      </div>
                    ) : (
                      <Badge className="bg-blue-100 text-blue-800 hover:bg-blue-100">
                        <Loader2 className="h-3 w-3 mr-1" /> On its way to your bank
                      </Badge>
                    )}
                  </TableCell>
                  <RecordDateCells created={o.created_at} updated={o.updated_at} />
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}

// The weekly bank transfers AllBoutiqs made, with UTR, proof and breakdown.
function BankTransfers({
  payouts,
  loading,
  onShowProof,
}: {
  payouts: VendorPayout[];
  loading: boolean;
  onShowProof: (path: string) => void;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Landmark className="h-4 w-4" /> Bank transfers from AllBoutiqs
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          Every Wednesday we transfer what's ready to your bank. It reaches your account within 1 working day (often
          sooner). Each transfer shows its bank reference (UTR) - match it with your bank statement - the proof of the
          transfer and the breakdown of every charge.
        </p>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="flex justify-center py-6">
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
          </div>
        ) : payouts.length === 0 ? (
          <p className="text-sm text-muted-foreground">No bank transfers yet - the first one comes on the Wednesday after your first order is ready.</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Payout day</TableHead>
                  <TableHead>Orders</TableHead>
                  <TableHead>Sales</TableHead>
                  <TableHead>Commission</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>To account</TableHead>
                  <TableHead>Status</TableHead>
                  <RecordDateHeads />
                  <TableHead></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {payouts.map((p) => (
                  <TableRow key={p.id} data-focus-id={[p.id, ...(p.vendor_order_ids ?? [])].join(" ")}>
                    <TableCell className="text-sm whitespace-nowrap">
                      {formatDate(new Date(p.payout_date ?? p.created_at))}
                      {/* The payout week (Wed-Tue, client C19). */}
                      <div className="text-xs text-muted-foreground">{payoutWeekOrders(p.payout_date ?? p.created_at)}</div>
                    </TableCell>
                    <TableCell className="text-sm">{p.order_count}</TableCell>
                    <TableCell className="text-sm tabular-nums">{rupees(Number(p.gross_sales))}</TableCell>
                    <TableCell className="text-sm text-muted-foreground tabular-nums">
                      -{rupees(Number(p.commission_amount))}
                    </TableCell>
                    <TableCell className="font-medium tabular-nums">{rupees(Number(p.net_payable))}</TableCell>
                    <TableCell className="font-mono text-xs">{p.bank_account_last4 ? `••${p.bank_account_last4}` : "—"}</TableCell>
                    <TableCell>
                      <TransferStatus p={p} />
                    </TableCell>
                    <RecordDateCells created={p.created_at} updated={p.updated_at} />
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        <PayoutBreakdownDialog
                          size="xs"
                          payout={{
                            id: p.id,
                            netPayable: Number(p.net_payable),
                            paymentReference: p.payment_reference,
                            paymentProofPath: p.payment_proof_path,
                          }}
                        />
                        {p.payment_proof_path && (
                          <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => onShowProof(p.payment_proof_path!)}>
                            <FileText className="h-3.5 w-3.5 mr-1" /> Proof
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
