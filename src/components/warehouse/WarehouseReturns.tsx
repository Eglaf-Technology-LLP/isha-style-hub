import { Badge } from "@/components/ui/badge";
import { itemOptionsLabel } from "@/lib/itemOptions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ArrowLeftRight, CheckCircle, ExternalLink, PackageOpen, RotateCcw, XCircle } from "lucide-react";
import { toast } from "sonner";
import { CourierOption } from "@/hooks/useShipments";
import { EwayBillPreview } from "@/lib/ewayBill";
import { WhReturn, WhSendBack } from "@/hooks/useWarehouseData";
import { ShipmentTimelineDialog } from "@/components/admin/ShipmentTimelineDialog";
import { formatShortDate, inr, returnStatusLabels, sendBackReasonLabels } from "@/lib/warehouse";
import { CourierPickerDialog } from "./CourierPickerDialog";
import { PromptDialog } from "./PromptDialog";
import { EmptyState, orderRef, runAction, runRpc, TrackLink, WarehouseViewProps } from "./shared";
import { RecordDateCells, RecordDateHeads } from "@/components/RecordDates";

const AWAITING_ARRIVAL = ["approved", "pickup_scheduled", "picked_up", "pickup_failed"];
const DONE = ["completed", "returned_to_customer", "replacement_shipped"];

const refundFor = (rr: WhReturn) =>
  Number(rr.refund_amount) > 0
    ? Number(rr.refund_amount)
    : rr.items.reduce((s, i) => s + Number(i.price ?? 0) * Number(i.quantity ?? 1), 0);

function ReturnItems({ rr }: { rr: WhReturn }) {
  return (
    <div className="space-y-1">
      {rr.items.map((i) => (
        <div key={i.order_item_id} className="text-xs">
          <span className="font-medium">{i.product_title}</span>
          <span className="text-muted-foreground">
            {" "}
            × {i.quantity}
            {itemOptionsLabel(i) && ` (${itemOptionsLabel(i)})`}
          </span>
          {rr.request_type === "exchange" && (i.exchange_to?.size || i.exchange_to?.color) && (
            <div className="text-primary">
              Exchange for {itemOptionsLabel({ size: i.exchange_to?.size, color: i.exchange_to?.color })}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function InspectButtons({ rr, onDone, replacement = false }: { rr: WhReturn; onDone: () => void; replacement?: boolean }) {
  const amount = refundFor(rr);
  const action = replacement ? "replacement_qc" : "return_qc";
  return (
    <div className="flex flex-wrap gap-2">
      <PromptDialog
        trigger={(open) => (
          <Button size="sm" className="h-8 text-xs gap-1" onClick={open}>
            <CheckCircle className="h-3 w-3" /> Pass
          </Button>
        )}
        title={replacement ? "Replacement passed inspection" : "Return passed inspection"}
        description={
          replacement
            ? "The replacement matches what the customer asked for and is in perfect condition."
            : rr.request_type === "return"
              ? `The items are unused, with tags. Passing refunds the customer ${inr(amount)} now (online payments; a Cash on Delivery order is flagged to admin to refund by hand) and the items go on to the boutique.`
              : "The old item is fine. It goes on to the boutique, and the replacement ships once it's here and passed."
        }
        label="Notes (optional)"
        confirmLabel="Pass"
        onConfirm={async (notes) => {
          const res = await runAction<{ refunded?: boolean; refund_error?: string | null }>(
            action,
            { return_request_id: rr.id, passed: true, notes },
            "Passed",
          );
          if (res?.refund_error) toast.warning(`Refund failed: ${res.refund_error} - admin has been told`);
          if (res) onDone();
          return !!res;
        }}
      />
      <PromptDialog
        trigger={(open) => (
          <Button size="sm" variant="destructive" className="h-8 text-xs gap-1" onClick={open}>
            <XCircle className="h-3 w-3" /> Fail
          </Button>
        )}
        title={replacement ? "Replacement failed inspection" : "Return failed inspection"}
        description={
          replacement
            ? "It goes back to the boutique, who are asked to send another."
            : "No refund. The items are packed to go back to the customer (see Pack & ship), and they're told why."
        }
        label="What's wrong?"
        placeholder={replacement ? "e.g. wrong size sent" : "e.g. tags removed, worn, item not ours"}
        multiline
        required
        confirmLabel="Fail"
        destructive
        onConfirm={async (notes) => {
          const res = await runAction(action, { return_request_id: rr.id, passed: false, notes }, "Marked as failed");
          if (res) onDone();
          return !!res;
        }}
      />
    </div>
  );
}

// Customer returns coming back through the warehouse. There is no exchange
// (4 Dec 2026); an older exchange request still shows as one.
export function ReturnsTab({ data }: WarehouseViewProps) {
  const rows = [...data.returns].sort((a, b) => {
    const rank = (r: WhReturn) => (DONE.includes(r.status) ? 2 : r.status === "at_warehouse" ? 0 : 1);
    return rank(a) - rank(b) || b.created_at.localeCompare(a.created_at);
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Returns</CardTitle>
        <CardDescription>
          Receive and inspect returns. A return that passes is refunded straight away and goes on to the boutique; one
          that fails goes back to the customer.
        </CardDescription>
      </CardHeader>
      <CardContent className="p-0">
        {rows.length === 0 ? (
          <EmptyState text="No returns coming through the warehouse." />
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Request</TableHead>
                  <TableHead>Items</TableHead>
                  <TableHead>Pickup</TableHead>
                  <TableHead>Status</TableHead>
                  <RecordDateHeads />
                  <TableHead>Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((rr) => {
                  const order = data.orders.get(rr.order_id);
                  const replacementShipment = rr.replacements[0] ?? null;
                  return (
                    <TableRow key={rr.id} data-focus-id={`${rr.id} ${rr.order_id}`}>
                      <TableCell className="text-xs">
                        <Badge variant="outline" className="gap-1 mb-1">
                          {rr.request_type === "return" ? <RotateCcw className="h-3 w-3" /> : <ArrowLeftRight className="h-3 w-3" />}
                          {rr.request_type === "return" ? "Return" : "Exchange"}
                        </Badge>
                        <div className="font-mono">{orderRef(rr.order_id)}</div>
                        <div className="text-muted-foreground">{order?.customer_name}</div>
                        <div className="text-muted-foreground">{rr.vendorNames.join(", ")}</div>
                        <div className="text-muted-foreground max-w-[200px] truncate" title={rr.reason}>
                          {rr.reason}
                        </div>
                      </TableCell>
                      <TableCell>
                        <ReturnItems rr={rr} />
                      </TableCell>
                      <TableCell>
                        <TrackLink shipment={rr.pickup} />
                        {rr.pickup?.status_raw && <div className="text-[11px] text-muted-foreground">{rr.pickup.status_raw}</div>}
                        {rr.received_at_warehouse_at && (
                          <div className="text-[11px] text-muted-foreground">
                            Received {formatShortDate(rr.received_at_warehouse_at)}
                            {rr.warehouse_shelf ? ` · shelf ${rr.warehouse_shelf}` : ""}
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant={rr.status === "qc_failed" ? "destructive" : "secondary"}>
                          {returnStatusLabels[rr.status] ?? rr.status}
                        </Badge>
                        {rr.warehouse_qc_notes && <div className="text-[11px] text-muted-foreground mt-1 max-w-[200px]">{rr.warehouse_qc_notes}</div>}
                        {rr.status === "qc_passed" && rr.request_type === "return" && (
                          <div className="text-[11px] text-amber-700 mt-1">Refund needs admin ({inr(refundFor(rr))})</div>
                        )}
                      </TableCell>
                      <RecordDateCells created={rr.created_at} updated={rr.updated_at} />
                      <TableCell className="space-y-2">
                        {/* "Receive" while the return is still with the courier is hidden
                            (user, 4 Dec 2026): commented out, not removed. When the courier
                            delivers it, courier-tracking-webhook moves it to at_warehouse and
                            "Confirm receipt" shows here as before. To bring Receive back, put
                            the commented condition back in front of the one below. */}
                        {/* AWAITING_ARRIVAL.includes(rr.status) || */}
                        {rr.status === "at_warehouse" && !rr.received_at_warehouse_at ? (
                          <PromptDialog
                            trigger={(open) => (
                              <Button size="sm" className="h-8 text-xs gap-1" onClick={open}>
                                <PackageOpen className="h-3 w-3" /> {rr.status === "at_warehouse" ? "Confirm receipt" : "Receive"}
                              </Button>
                            )}
                            title="Receive the returned items"
                            description={`Check the parcel holds ${rr.items.reduce((s, i) => s + i.quantity, 0)} piece(s) from order ${orderRef(rr.order_id)}.`}
                            label="Shelf / bin (optional)"
                            placeholder="e.g. R-2"
                            confirmLabel="Mark received"
                            onConfirm={async (shelf) => {
                              const ok = await runRpc("warehouse_receive_return", { _return_request_id: rr.id, _shelf: shelf || null }, "Return received");
                              if (ok) data.refetch();
                              return ok;
                            }}
                          />
                        ) : rr.status === "at_warehouse" ? (
                          <InspectButtons rr={rr} onDone={data.refetch} />
                        ) : null}

                        {rr.request_type === "exchange" && !DONE.includes(rr.status) && rr.status !== "qc_failed" && (
                          <div className="rounded-md border border-border p-2 space-y-1.5 text-xs">
                            <p className="font-medium">Replacement from the boutique</p>
                            {rr.replacement_received_at ? (
                              rr.replacement_qc_status === "passed" ? (
                                <p className="text-green-700">
                                  Passed{rr.warehouse_qc_status === "passed" ? " - pack it in Pack & ship" : " - waiting for the old item"}
                                </p>
                              ) : (
                                <InspectButtons rr={rr} onDone={data.refetch} replacement />
                              )
                            ) : (
                              <>
                                {replacementShipment ? (
                                  <TrackLink shipment={replacementShipment} />
                                ) : (
                                  <p className="text-muted-foreground">Not sent by the boutique yet</p>
                                )}
                                {rr.replacement_qc_notes && (
                                  <p className="text-destructive">Last one failed: {rr.replacement_qc_notes}</p>
                                )}
                                {replacementShipment && (
                                  <PromptDialog
                                    trigger={(open) => (
                                      <Button size="sm" variant="outline" className="h-7 text-xs" onClick={open}>
                                        Receive replacement
                                      </Button>
                                    )}
                                    title="Replacement received?"
                                    confirmLabel="Mark received"
                                    onConfirm={async () => {
                                      const ok = await runRpc("warehouse_receive_replacement", { _return_request_id: rr.id }, "Replacement received");
                                      if (ok) data.refetch();
                                      return ok;
                                    }}
                                  />
                                )}
                              </>
                            )}
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ---------- Back to boutiques: what each parcel is and where it has got to ----------
// (client, 2 Dec 2026: show which item is a return and which a replacement,
// where it is on its way back, and where the replacement is.)

type SendBackKind = "return" | "replacement" | "cancelled";

const SEND_BACK_KIND: Record<string, SendBackKind> = {
  return_forward: "return",
  exchange_forward: "replacement",
  qc_failed_replacement: "replacement",
  replacement_qc_failed: "replacement",
  replacement_unused: "replacement",
  qc_failed: "cancelled",
  order_cancelled: "cancelled",
  rto_cancelled: "cancelled",
};

const KIND_BADGE: Record<SendBackKind, { label: string; className: string }> = {
  return: { label: "Return", className: "bg-blue-100 text-blue-800" },
  replacement: { label: "Replacement", className: "bg-purple-100 text-purple-800" },
  cancelled: { label: "Cancelled order", className: "bg-gray-100 text-gray-800" },
};

// What this parcel is, in one line.
const KIND_NOTE: Record<string, string> = {
  return_forward: "The customer returned it; it passed our inspection.",
  exchange_forward: "The customer exchanged it: this is the old piece.",
  qc_failed_replacement: "Failed our inspection; the boutique sends a replacement.",
  replacement_qc_failed: "The boutique's replacement failed our inspection.",
  replacement_unused: "Replacement not needed: the customer's old piece failed inspection.",
  qc_failed: "Failed our inspection; the item was cancelled and refunded.",
  order_cancelled: "The order was cancelled after it reached us.",
  rto_cancelled: "Couldn't be delivered, and the order was cancelled.",
};

const IN_TRANSIT = ["picked_up", "in_transit", "out_for_delivery"];

// Where the parcel back to the boutique has got to.
function sendBackStage(sb: WhSendBack): { label: string; className: string; when: string | null } {
  const s = sb.shipment;
  if (sb.status === "cancelled") return { label: "Cancelled", className: "bg-gray-100 text-gray-800", when: null };
  if (sb.status === "delivered" || s?.status === "delivered") {
    return { label: "Delivered to the boutique", className: "bg-green-100 text-green-800", when: s?.delivered_at ?? null };
  }
  if (sb.status === "required" || !s || s.status === "cancelled") {
    return { label: "At the warehouse - courier not booked", className: "bg-amber-100 text-amber-800", when: null };
  }
  const blue = "bg-blue-100 text-blue-800";
  const indigo = "bg-indigo-100 text-indigo-800";
  const red = "bg-red-100 text-red-800";
  switch (s.status) {
    case "pickup_scheduled":
      return { label: "Pickup scheduled", className: blue, when: null };
    case "picked_up":
      return { label: "Picked up from the warehouse", className: indigo, when: s.picked_up_at };
    case "in_transit":
      return { label: "On the way to the boutique", className: indigo, when: s.picked_up_at };
    case "out_for_delivery":
      return { label: "Out for delivery to the boutique", className: indigo, when: null };
    case "ndr":
      return { label: "Delivery to the boutique failed", className: "bg-orange-100 text-orange-800", when: null };
    case "rto":
      return { label: "Coming back to the warehouse", className: red, when: null };
    case "lost":
      return { label: "Lost by the courier", className: red, when: null };
    default:
      return { label: "Courier booked", className: blue, when: s.created_at };
  }
}

type WhData = WarehouseViewProps["data"];

// Where the replacement for this piece has got to (replacement parcels only).
function replacementStage(sb: WhSendBack, data: WhData): string | null {
  const toCustomer = (dispatch: WhData["dispatches"][number] | undefined): string | null => {
    if (!dispatch) return null;
    const s = dispatch.shipment;
    if (dispatch.status === "delivered" || s?.status === "delivered") {
      return `Delivered to the customer${s?.delivered_at ? ` (${formatShortDate(s.delivered_at)})` : ""}`;
    }
    if (dispatch.status === "rto") return "Couldn't be delivered - coming back to the warehouse";
    if (dispatch.status === "shipped" || (s && IN_TRANSIT.includes(s.status))) return "On the way to the customer";
    if (dispatch.status === "booked") return "Packed and booked to the customer";
    return "Being packed for the customer";
  };

  if (sb.reason === "replacement_unused") return null;

  // An exchange: the boutique sends a new piece to the warehouse, which sends it on.
  if (sb.reason === "exchange_forward" || sb.reason === "replacement_qc_failed") {
    const rr = data.returns.find((r) => r.id === sb.return_request_id);
    if (!rr) return null;
    const shipped = toCustomer(data.dispatches.find((d) => d.return_request_id === rr.id && d.purpose === "exchange_replacement"));
    if (shipped) return shipped;
    if (rr.replacement_qc_status === "passed") return "At the warehouse - passed inspection";
    if (rr.replacement_qc_status === "failed") return "Failed inspection at the warehouse";
    if (rr.replacement_received_at) return "At the warehouse - awaiting inspection";
    const inbound = rr.replacements.find((s) => s.status !== "cancelled");
    if (inbound?.status === "delivered") return "Reached the warehouse";
    if (inbound && IN_TRANSIT.includes(inbound.status)) return "On the way from the boutique to the warehouse";
    if (inbound) return "The boutique booked the courier to the warehouse";
    return "Waiting for the boutique to send it";
  }

  // Failed inspection: the boutique sends the order's piece again.
  if (sb.reason === "qc_failed_replacement") {
    const part = data.vendorOrders.find((v) => v.id === sb.vendor_order_id);
    if (!part) return null;
    const shipped = toCustomer(part.dispatch_id ? data.dispatches.find((d) => d.id === part.dispatch_id) : undefined);
    if (shipped) return shipped;
    switch (part.status) {
      case "delivered":
        return "Delivered to the customer";
      case "shipped":
      case "out_for_delivery":
        return "On the way to the customer";
      case "at_warehouse":
        return part.qc_status === "passed" ? "At the warehouse - passed inspection" : "At the warehouse - awaiting inspection";
      case "qc_failed":
        return "Failed inspection again";
      case "in_transit_to_warehouse":
        return "On the way from the boutique to the warehouse";
      case "processing":
        return "The boutique booked the courier to the warehouse";
      case "cancelled":
        return "Order cancelled";
      default:
        return "Waiting for the boutique to send it";
    }
  }
  return null;
}

// What an exchanged piece is being swapped for ("Size M · Colour Red").
function exchangeTarget(sb: WhSendBack, data: WhData, orderItemId: string | undefined): string | null {
  if (sb.reason !== "exchange_forward" || !orderItemId) return null;
  const rr = data.returns.find((r) => r.id === sb.return_request_id);
  const to = rr?.items.find((i) => i.order_item_id === orderItemId)?.exchange_to;
  return to ? itemOptionsLabel({ size: to.size, color: to.color }) || null : null;
}

// Items going back from the warehouse to their boutique.
export function SendBacksTab({ data }: WarehouseViewProps) {
  const rows = [...data.sendBacks].sort((a, b) => {
    const rank = (s: string) => (s === "required" ? 0 : s === "booked" ? 1 : 2);
    return rank(a.status) - rank(b.status) || b.created_at.localeCompare(a.created_at);
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Back to boutiques</CardTitle>
        <CardDescription>
          Cancelled orders, items that failed inspection, and returns that passed - each booked back to its boutique.
          AllBoutiqs books the courier. On returned, refused and RTO orders, and items that failed inspection, the
          boutique pays one fixed courier charge, deducted in its payout (Terms &amp; Working Process 2.2).
        </CardDescription>
      </CardHeader>
      <CardContent className="p-0">
        {rows.length === 0 ? (
          <EmptyState text="Nothing to send back to boutiques." />
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Boutique</TableHead>
                  <TableHead>Why</TableHead>
                  <TableHead>Items</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Courier</TableHead>
                  <RecordDateHeads />
                  <TableHead></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((sb) => (
                  <TableRow key={sb.id} data-focus-id={sb.id}>
                    <TableCell className="text-sm">
                      {sb.vendor_name}
                      <div className="text-xs font-mono text-muted-foreground">{orderRef(sb.order_id)}</div>
                    </TableCell>
                    <TableCell className="text-xs">
                      {sendBackReasonLabels[sb.reason] ?? sb.reason}
                      {sb.notes && <div className="text-muted-foreground max-w-[200px]">{sb.notes}</div>}
                    </TableCell>
                    <TableCell className="text-xs">
                      {sb.items.map((i, idx) => {
                        const swappedFor = exchangeTarget(sb, data, i.order_item_id);
                        return (
                          <div key={idx}>
                            {i.product_title} × {i.quantity}
                            {itemOptionsLabel(i) && <span className="text-muted-foreground"> ({itemOptionsLabel(i)})</span>}
                            {swappedFor && <div className="text-purple-800">Customer gets instead: {swappedFor}</div>}
                          </div>
                        );
                      })}
                    </TableCell>
                    <TableCell className="min-w-[220px] text-xs">
                      {(() => {
                        const kind = KIND_BADGE[SEND_BACK_KIND[sb.reason] ?? "cancelled"];
                        const stage = sendBackStage(sb);
                        const replacement = SEND_BACK_KIND[sb.reason] === "replacement" ? replacementStage(sb, data) : null;
                        return (
                          <div className="space-y-1.5">
                            <Badge className={kind.className}>{kind.label}</Badge>
                            {KIND_NOTE[sb.reason] && <div className="text-muted-foreground">{KIND_NOTE[sb.reason]}</div>}
                            <div>
                              <span className="text-muted-foreground">Back to boutique: </span>
                              <Badge className={stage.className}>{stage.label}</Badge>
                              {stage.when && <span className="ml-1 text-muted-foreground">{formatShortDate(stage.when)}</span>}
                            </div>
                            {sb.shipment?.status_raw && sb.status === "booked" && (
                              <div className="text-[11px] text-muted-foreground">{sb.shipment.status_raw}</div>
                            )}
                            {replacement && (
                              <div>
                                <span className="text-muted-foreground">Replacement: </span>
                                <span className="font-medium">{replacement}</span>
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </TableCell>
                    <TableCell>
                      {sb.shipment && sb.status !== "required" && sb.shipment.status !== "cancelled" ? (
                        <div className="space-y-1">
                          <TrackLink shipment={sb.shipment} />
                          <div className="flex flex-wrap items-center gap-2">
                            {sb.shipment.label_url && sb.status === "booked" && (
                              <a href={sb.shipment.label_url} target="_blank" rel="noreferrer" className="text-primary inline-flex items-center gap-0.5 hover:underline text-xs">
                                Label <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                            {/* Every courier scan on the way back (client, 2 Dec 2026). */}
                            <ShipmentTimelineDialog shipmentId={sb.shipment.id} awbCode={sb.shipment.awb_code} />
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">Not booked</span>
                      )}
                    </TableCell>
                    <RecordDateCells created={sb.created_at} updated={sb.updated_at} />
                    <TableCell>
                      {sb.status === "required" && (
                        <CourierPickerDialog
                          triggerLabel="Choose courier & book"
                          title={`Send back to ${sb.vendor_name}`}
                          description="From the warehouse to the boutique's pickup address."
                          loadRates={async () => {
                            const res = await runAction<{ couriers: CourierOption[]; isCod: boolean; weightKg?: number; eway_bills?: EwayBillPreview[] }>(
                              "parcel_rates",
                              { send_back_id: sb.id },
                            );
                            return res && res.couriers ? { ...res, ewayBills: res.eway_bills ?? [] } : null;
                          }}
                          onBook={async (courierId, etd, courierName) => {
                            // Over the e-way bill limit it waits for AllBoutiqs to make one.
                            const res = await runAction<{ eway_bill_pending?: boolean; eway_bills?: EwayBillPreview[] }>("book_send_back", {
                              send_back_id: sb.id,
                              courier_id: courierId,
                              courier_name: courierName,
                              courier_etd: etd,
                            });
                            if (!res) return false;
                            if (res.eway_bill_pending) {
                              toast.info("E-way bill asked for - book again once it's in");
                              return { ewayBills: res.eway_bills ?? [] };
                            }
                            toast.success("Booked - pickup requested");
                            data.refetch();
                            return true;
                          }}
                        />
                      )}
                      {sb.status === "booked" && sb.shipment && ["pending", "awb_assigned", "pickup_scheduled"].includes(sb.shipment.status) && (
                        <PromptDialog
                          trigger={(open) => (
                            <Button size="sm" variant="ghost" className="h-8 text-xs text-destructive" onClick={open}>
                              Cancel booking
                            </Button>
                          )}
                          title="Cancel this courier booking?"
                          confirmLabel="Cancel booking"
                          destructive
                          onConfirm={async () => {
                            const res = await runAction("cancel_send_back_booking", { send_back_id: sb.id }, "Booking cancelled");
                            if (res) data.refetch();
                            return !!res;
                          }}
                        />
                      )}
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
