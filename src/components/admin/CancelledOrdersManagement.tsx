import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Loader2, Ban } from "lucide-react";
import { CANCELLED_BY_LABEL, useOrderCancellations, type OrderCancellation } from "@/hooks/useOrderCancellations";
import { VendorOrderDetailsDialog } from "./VendorOrderDetailsDialog";
import { RefundSummaryView } from "@/components/RefundSummaryCell";
import { useFlashFocus } from "@/hooks/useDeepLink";
import { formatDate } from "@/lib/dates";
import { formatMoney, orderRef } from "@/lib/format";
import { RecordDateCells, RecordDateHeads } from "@/components/RecordDates";
import { CANCELLATION_FEE_PCT, NO_CANCELLATION_FEE } from "@/lib/orderCancel";

const cancelledByClass: Record<OrderCancellation["cancelledBy"], string> = {
  customer: "bg-blue-50 text-blue-800 border-blue-200",
  boutique: "bg-amber-50 text-amber-800 border-amber-200",
  allboutiqs: "bg-muted text-foreground",
};

// What was kept back (client, 14 Dec 2026): 5% (GST included) on a
// customer's own cancel refunded to the original payment; nothing to the
// wallet, or when the boutique or AllBoutiqs cancels. One wording for none.
function CancellationFee({ c }: { c: OrderCancellation }) {
  if (c.cancellationFee > 0) {
    return (
      <div className="flex flex-col">
        <span className="font-medium">{formatMoney(c.cancellationFee)}</span>
        <span className="text-xs text-muted-foreground">{CANCELLATION_FEE_PCT}% · GST included</span>
      </div>
    );
  }
  return <span className="text-muted-foreground">{NO_CANCELLATION_FEE}</span>;
}

interface CancelledOrdersManagementProps {
  isAdmin: boolean;
}

// A dedicated view of order_cancellations rather than a status filter on the
// flat Orders tab - a per-vendor partial cancellation never flips the
// parent orders.order_status, so it would never show up there at all.
export function CancelledOrdersManagement({ isAdmin }: CancelledOrdersManagementProps) {
  const { cancellations, loading } = useOrderCancellations(isAdmin);
  useFlashFocus(!loading);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const alreadyShippedCount = cancellations.filter((c) => c.wasAlreadyShipped).length;

  return (
    <Card>
      <div className="flex flex-row items-center justify-between p-6 border-b border-border flex-wrap gap-3">
        <div>
          <h3 className="text-lg font-semibold">Cancelled Orders</h3>
          <p className="text-sm text-muted-foreground">
            Every full or per-vendor cancellation: who cancelled it, why, the refund and any cancellation fee, and whether
            the courier had already picked it up
          </p>
        </div>
        {alreadyShippedCount > 0 && (
          <Badge variant="destructive">{alreadyShippedCount} already shipped</Badge>
        )}
      </div>

      <CardContent className="p-0">
        {cancellations.length === 0 ? (
          <div className="text-center py-12">
            <Ban className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
            <h3 className="text-lg font-medium mb-2">No cancellations yet</h3>
            <p className="text-muted-foreground">Cancelled orders and shipments will appear here</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12">#</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Order</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Vendor</TableHead>
                  <TableHead>Cancelled by</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead>Shipped?</TableHead>
                  <TableHead>Refund</TableHead>
                  <TableHead>Cancellation fee</TableHead>
                  <RecordDateHeads />
                  <TableHead></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {cancellations.map((c, idx) => (
                  <TableRow key={c.id} data-focus-id={`${c.vendorOrderId ?? ""} ${c.orderId}`.trim()}>
                    <TableCell className="text-sm text-muted-foreground">{idx + 1}</TableCell>
                    <TableCell className="text-sm whitespace-nowrap">
                      {formatDate(new Date(c.createdAt))}
                    </TableCell>
                    <TableCell className="font-mono text-xs">{orderRef(c.orderId)}</TableCell>
                    <TableCell className="text-sm">
                      <div>{c.customerName}</div>
                      <div className="text-xs text-muted-foreground">{c.customerEmail}</div>
                    </TableCell>
                    <TableCell className="text-sm">{c.vendorName}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className={cancelledByClass[c.cancelledBy]}>
                        {CANCELLED_BY_LABEL[c.cancelledBy]}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground max-w-xs truncate" title={c.reason ?? ""}>
                      {c.reason || "—"}
                    </TableCell>
                    <TableCell>
                      {c.wasAlreadyShipped ? (
                        <Badge variant="destructive">Yes</Badge>
                      ) : (
                        <Badge variant="secondary">No</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-sm">
                      {/* As in the boutique's Orders > Refunds: the wallet share
                          too, not only a gateway refund (client, 2 Dec 2026). */}
                      {c.refund ? (
                        <RefundSummaryView summary={c.refund} orderId={c.orderId} vendorOrderId={c.vendorOrderId} />
                      ) : (
                        <span className="text-muted-foreground" title="Cash on Delivery or not paid: nothing was paid for this part">
                          No refund due
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-sm whitespace-nowrap">
                      <CancellationFee c={c} />
                    </TableCell>
                    <RecordDateCells created={c.createdAt} updated={c.updatedAt} />
                    <TableCell>
                      <VendorOrderDetailsDialog vendorOrderId={c.vendorOrderId} />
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
