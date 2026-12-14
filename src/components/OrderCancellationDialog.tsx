import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Loader2, Ban } from "lucide-react";
import { toast } from "sonner";
import { invokeEdgeFunction } from "@/lib/invokeEdgeFunction";
import { formatMoney } from "@/lib/format";
import { RefundMethodPicker } from "@/components/RefundMethodPicker";
import { RefundMethod } from "@/lib/wallet";
import { useRefundCharge } from "@/hooks/useWallet";
import { isPartCancellableByCustomer } from "@/lib/orderCancel";

// vendorOrderId/vendorOrderStatus are internal grouping keys only - the
// customer never sees a vendor name or grouping label anywhere in this
// dialog, just their own products.
export interface CancellableOrderItem {
  id: string;
  vendorOrderId: string;
  vendorOrderStatus: string;
  productTitle: string;
  variantTitle: string | null;
  size: string | null;
  color: string | null;
  quantity: number;
  price: number;
  image: string | null;
}

interface OrderCancellationDialogProps {
  orderId: string;
  items: CancellableOrderItem[];
  // What cancelling each boutique part refunds (partCancelRefund), by
  // vendor_order id - shown before Confirm Cancellation.
  partRefunds?: Record<string, number>;
  // Cash on Delivery: nothing was paid, so nothing to refund.
  isCashOnDelivery?: boolean;
  isPaidOnline: boolean;
  // Paid wholly from the AllBoutiqs wallet: the refund goes back there.
  isPaidFromWallet?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
}

const CANCEL_REASONS = [
  "Changed my mind",
  "Found a better price",
  "Ordering by mistake",
  "Delivery taking too long",
  "Other",
];

// A part can be cancelled only until the courier picks it up
// (isPartCancellableByCustomer). "dispatched": already in the warehouse's
// booked parcel to the customer.
const FINISHED_STATUSES = ["delivered", "cancelled", "returned"];
const blockedNote = (status: string) =>
  FINISHED_STATUSES.includes(status)
    ? `Already ${status} - can't be cancelled`
    : "Already with the courier - can't be cancelled";

export function OrderCancellationDialog({
  orderId,
  items,
  partRefunds,
  isCashOnDelivery = false,
  isPaidOnline,
  isPaidFromWallet = false,
  open,
  onOpenChange,
  onSuccess,
}: OrderCancellationDialogProps) {
  // Items that ship together (same underlying shipment) are always
  // selected/deselected as one unit - the customer picks products, but a
  // partially-packed shipment can't be split, so the group moves together.
  const groups = useMemo(() => {
    const byVendorOrder = new Map<string, CancellableOrderItem[]>();
    for (const item of items) {
      const list = byVendorOrder.get(item.vendorOrderId) ?? [];
      list.push(item);
      byVendorOrder.set(item.vendorOrderId, list);
    }
    return [...byVendorOrder.entries()].map(([vendorOrderId, groupItems]) => ({
      vendorOrderId,
      items: groupItems,
      blocked: !isPartCancellableByCustomer(groupItems[0].vendorOrderStatus),
    }));
  }, [items]);

  const [selectedGroupIds, setSelectedGroupIds] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(groups.filter((g) => !g.blocked).map((g) => [g.vendorOrderId, true])),
  );
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  // A paid order: the customer chooses their wallet or the original payment.
  const [refundMethod, setRefundMethod] = useState<RefundMethod | null>(isPaidFromWallet ? "wallet" : null);
  const needsRefundChoice = isPaidOnline && !isPaidFromWallet;
  const refundCharge = useRefundCharge();

  const toggleGroup = (vendorOrderId: string) => {
    setSelectedGroupIds((prev) => ({ ...prev, [vendorOrderId]: !prev[vendorOrderId] }));
  };

  const hasSelection = Object.values(selectedGroupIds).some(Boolean);
  // The refund for what's ticked, before any cancellation fee (the picker
  // shows what each refund method gives back).
  const selectedRefund = partRefunds
    ? groups
        .filter((g) => !g.blocked && selectedGroupIds[g.vendorOrderId])
        .reduce((sum, g) => sum + Number(partRefunds[g.vendorOrderId] ?? 0), 0)
    : null;

  const handleSubmit = async () => {
    if (!reason || !hasSelection) return;
    if (needsRefundChoice && !refundMethod) {
      toast.error("Please choose how you'd like your refund");
      return;
    }
    setSubmitting(true);

    const fullReason = reason === "Other" && notes.trim() ? notes.trim() : reason;
    const vendorOrderIds = groups.filter((g) => selectedGroupIds[g.vendorOrderId]).map((g) => g.vendorOrderId);

    const { data, errorMessage } = await invokeEdgeFunction<{
      cancelled: {
        vendor_order_id: string;
        refund_id: string | null;
        wallet_refund: number;
        refund_charge: number;
        refund_error: string | null;
      }[];
      skipped: { vendor_order_id: string; reason: string }[];
    }>("cancel-order-items", {
      vendor_order_ids: vendorOrderIds,
      reason: fullReason,
      refund_method: needsRefundChoice || isPaidFromWallet ? refundMethod : undefined,
    });

    setSubmitting(false);

    if (errorMessage) {
      toast.error(errorMessage);
      return;
    }

    const cancelledCount = data?.cancelled.length ?? 0;
    const skippedCount = data?.skipped.length ?? 0;
    const anyRefundError = data?.cancelled.some((c) => c.refund_error);
    const walletRefund = (data?.cancelled ?? []).reduce((sum, c) => sum + Number(c.wallet_refund ?? 0), 0);
    const refundCharged = (data?.cancelled ?? []).reduce((sum, c) => sum + Number(c.refund_charge ?? 0), 0);
    const walletNote = walletRefund > 0 ? ` ${formatMoney(walletRefund)} has been added to your wallet.` : "";
    const chargeNote =
      refundCharged > 0 ? ` A cancellation fee of ${formatMoney(refundCharged)} (GST included) was kept.` : "";

    if (cancelledCount === 0) {
      toast.error("Nothing could be cancelled - those items have already progressed too far.");
    } else if (anyRefundError) {
      toast.warning(
        "Order cancelled, but your refund couldn't be processed automatically. Our team has been notified and will follow up.",
      );
    } else if (skippedCount > 0) {
      toast.success(`${cancelledCount} item${cancelledCount > 1 ? "s" : ""} cancelled. ${skippedCount} item${skippedCount > 1 ? "s" : ""} had already progressed too far to cancel.${walletNote}${chargeNote}`);
    } else if (walletNote) {
      toast.success(`Order cancelled.${walletNote}${chargeNote}`);
    } else {
      toast.success(isPaidOnline ? `Order cancelled. Your refund is on its way.${chargeNote}` : "Order cancelled.");
    }

    setReason("");
    setNotes("");
    onOpenChange(false);
    onSuccess?.();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Cancel Order</DialogTitle>
          <DialogDescription>Select the items you'd like to cancel. This can't be undone.</DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <div className="space-y-3">
            {groups.map((group) => (
              <div key={group.vendorOrderId} className="space-y-1.5">
                {group.items.map((item) => (
                  <div
                    key={item.id}
                    className={`flex items-center gap-3 p-2.5 border border-border rounded-lg ${group.blocked ? "opacity-60" : ""}`}
                  >
                    <Checkbox
                      checked={!group.blocked && !!selectedGroupIds[group.vendorOrderId]}
                      onCheckedChange={() => toggleGroup(group.vendorOrderId)}
                      disabled={group.blocked}
                    />
                    {item.image ? (
                      <img src={item.image} alt="" className="h-12 w-12 rounded-md object-cover shrink-0" />
                    ) : (
                      <div className="h-12 w-12 rounded-md bg-muted shrink-0" />
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-sm truncate">{item.productTitle}</p>
                      <p className="text-xs text-muted-foreground">
                        {item.variantTitle && <span>{item.variantTitle}</span>}
                        {item.size && <span> • Size: {item.size}</span>}
                        {item.color && <span> • Colour: {item.color}</span>}
                        {" • "}Qty: {item.quantity} • {formatMoney((item.price * item.quantity))}
                      </p>
                      {group.blocked && (
                        <p className="text-xs text-destructive mt-0.5">
                          {blockedNote(group.items[0].vendorOrderStatus)}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
                {group.items.length > 1 && !group.blocked && (
                  <p className="text-[11px] text-muted-foreground pl-2">These items ship together</p>
                )}
              </div>
            ))}
          </div>

          <div>
            <Label className="text-sm font-medium mb-2 block">Reason for cancelling</Label>
            <RadioGroup value={reason} onValueChange={setReason} className="space-y-2">
              {CANCEL_REASONS.map((r) => (
                <div key={r} className="flex items-center gap-2">
                  <RadioGroupItem value={r} id={`cancel-reason-${r}`} />
                  <Label htmlFor={`cancel-reason-${r}`} className="cursor-pointer text-sm">
                    {r}
                  </Label>
                </div>
              ))}
            </RadioGroup>
          </div>

          {reason === "Other" && (
            <div>
              <Label className="text-sm font-medium mb-2 block">Tell us more (optional)</Label>
              <Textarea
                placeholder="What happened?"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
              />
            </div>
          )}

          {(needsRefundChoice || isPaidFromWallet) && (
            <RefundMethodPicker
              options={isPaidFromWallet ? ["wallet"] : ["wallet", "original"]}
              value={refundMethod}
              onChange={setRefundMethod}
              context="cancel"
              orderId={orderId}
              charge={refundCharge}
              refundAmount={hasSelection ? selectedRefund : null}
            />
          )}

          {isCashOnDelivery && (
            <p className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">
              Cash on Delivery: you haven't paid for this order, so there is nothing to refund and no cancellation fee.
            </p>
          )}

          <Button
            className="w-full"
            variant="destructive"
            onClick={handleSubmit}
            disabled={submitting || !reason || !hasSelection || (needsRefundChoice && !refundMethod)}
          >
            {submitting ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Ban className="h-4 w-4 mr-2" />}
            Confirm Cancellation
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
