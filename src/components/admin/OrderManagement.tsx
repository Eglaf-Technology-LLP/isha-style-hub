import { useState } from "react";
import { MINUS_AMOUNT } from "@/lib/amountTone";
import { itemOptionsLabel } from "@/lib/itemOptions";
import { CustomisationDetails } from "@/components/CustomisationDetails";
import { MadeToOrderBadge } from "@/components/MadeToOrderNote";
import { readSoldOutTerms } from "@/lib/soldOutMadeToOrder";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  ShoppingCart,
  Loader2,
  Eye,
  Package,
  MapPin,
  Phone,
  Mail,
  User,
} from "lucide-react";
import { useOrders, Order, OrderItem } from "@/hooks/useOrders";
import { Input } from "@/components/ui/input";
import { VendorFilterSelect } from "./VendorFilterSelect";
import { OrderFulfillmentSection } from "./OrderFulfillmentSection";
import { NdrQueue } from "./NdrQueue";
import { usePagination } from "@/hooks/usePagination";
import { useFocusTarget } from "@/hooks/useDeepLink";
import { toast } from "sonner";
import { PaginationBar } from "@/components/PaginationBar";
import { useListSeenTracking } from "@/hooks/useListSeenTracking";
import { formatDate, formatDateTime } from "@/lib/dates";
import { formatMoney, orderIdQuery, orderRef } from "@/lib/format";
import { paymentModeName } from "@/lib/paymentMode";
import { useGoodsSplitter } from "@/lib/orderAmounts";
import { GoodsSplitRows } from "@/components/GoodsSplitRows";
import { RecordDateCells, RecordDateHeads } from "@/components/RecordDates";

interface OrderManagementProps {
  isAdmin: boolean;
}

interface OrderPartRow {
  id: string;
  boutique: string;
  listingType: string;
  shipBy: string | null;
  cancelled: boolean;
}

// Each boutique part of an order for the Boutique / Listing type / Ship-by
// date columns (client corrections Part 2, A13.1). Listing type is how its
// pieces were ordered (order_items.made_to_order, set at order time);
// Ship-by is the day the boutique must hand the parcel to the courier
// (vendor_orders.ready_by - the "Hand to courier by" it sees). A line made
// after the order with sold_out_terms is a Ready to Ship sold-out size the
// boutique makes: "Make to order", not "Made to Order" (user, 17 Dec 2026).
function orderParts(order: Order): OrderPartRow[] {
  const all = (order.vendor_orders ?? []).map((vo) => {
    const items = (order.order_items ?? []).filter((i) => i.vendor_order_id === vo.id);
    const kinds = [
      items.some((i) => i.made_to_order && !readSoldOutTerms(i.sold_out_terms)) && "Made to Order",
      items.some((i) => !i.made_to_order) && "Ready to Ship",
      items.some((i) => i.made_to_order && readSoldOutTerms(i.sold_out_terms)) && "Make to order",
    ].filter(Boolean);
    return {
      id: vo.id,
      boutique: vo.vendor?.name ?? "—",
      listingType: kinds.length ? kinds.join(" + ") : "Ready to Ship",
      shipBy: vo.ready_by,
      cancelled: vo.status === "cancelled",
    };
  });
  // Cancelled parts only when nothing else is left.
  const live = all.filter((p) => !p.cancelled);
  return live.length ? live : all;
}

function PartLines({ parts, render }: { parts: OrderPartRow[]; render: (p: OrderPartRow) => string }) {
  if (parts.length === 0) return <span className="text-muted-foreground">—</span>;
  return (
    <div className="space-y-1">
      {parts.map((p) => (
        <div key={p.id} className={p.cancelled ? "text-muted-foreground line-through" : ""}>
          {render(p)}
        </div>
      ))}
    </div>
  );
}

export function OrderManagement({ isAdmin }: OrderManagementProps) {
  const { orders, unpaidOrders, loading, updatePaymentStatus } = useOrders(isAdmin);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [isViewDialogOpen, setIsViewDialogOpen] = useState(false);
  const [vendorFilter, setVendorFilter] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusTab, setStatusTab] = useState<
    "all" | "pending" | "confirmed" | "processing" | "shipped" | "delivered" | "cancelled" | "unpaid"
  >("all");
  const [paymentFilter, setPaymentFilter] = useState<"all" | "paid" | "pending" | "failed" | "refunded">("all");
  const { lastSeenAt, markSeen } = useListSeenTracking("orders_admin");

  // Same reasoning as the vendor-side Orders tab: with real volume, one
  // flat table with only a name/email search is too slow to actually work
  // with - a status tab strip with live counts gets straight to "what's
  // pending" or "what's cancelled" without scrolling past everything else.
  const STATUS_TABS: { key: typeof statusTab; label: string }[] = [
    { key: "all", label: "All Orders" },
    { key: "pending", label: "Pending" },
    { key: "confirmed", label: "Confirmed" },
    { key: "processing", label: "Processing" },
    { key: "shipped", label: "Shipped" },
    { key: "delivered", label: "Delivered" },
    { key: "cancelled", label: "Cancelled" },
    // Online checkouts whose payment never went through - not orders, so
    // kept out of every other tab and count.
    { key: "unpaid", label: "Payment not completed" },
  ];
  // "All Orders" stays an honest live total - it's the count of everything,
  // not a notification. Every other tab's number is "how many changed into
  // this status since I last opened this tab" - opening it (below) marks
  // it seen, so the count only comes back once something genuinely new
  // lands there, instead of nagging forever about orders already reviewed.
  const statusCounts = Object.fromEntries(
    STATUS_TABS.map((t) => {
      if (t.key === "all") return [t.key, orders.length];
      // Live: checkouts still waiting for payment (not yet released).
      if (t.key === "unpaid") return [t.key, unpaidOrders.filter((o) => o.order_status !== "cancelled").length];
      const seenAt = lastSeenAt(t.key);
      const count = orders.filter(
        (o) => o.order_status === t.key && (!seenAt || new Date(o.updated_at) > new Date(seenAt)),
      ).length;
      return [t.key, count];
    }),
  ) as Record<typeof statusTab, number>;

  const visibleOrders = (statusTab === "unpaid" ? unpaidOrders : orders).filter((o) => {
    if (statusTab !== "all" && statusTab !== "unpaid" && o.order_status !== statusTab) return false;
    if (paymentFilter !== "all" && o.payment_status !== paymentFilter) return false;
    // A cancelled order has nothing left to collect: it isn't "Payment
    // Pending" (client, 7 Dec 2026) - the Cancelled tab lists it.
    if (paymentFilter === "pending" && o.order_status === "cancelled") return false;
    if (vendorFilter && !o.order_items?.some((i) => i.vendor_id === vendorFilter)) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const matchesId = o.id.toLowerCase().includes(orderIdQuery(searchQuery));
      const matchesCustomer = o.customer_name?.toLowerCase().includes(q);
      const matchesEmail = o.customer_email?.toLowerCase().includes(q);
      const matchesItems = o.order_items?.some(
        (i) => i.product_title.toLowerCase().includes(q) || (i.sku || "").toLowerCase().includes(q),
      );
      if (!matchesId && !matchesCustomer && !matchesEmail && !matchesItems) return false;
    }
    return true;
  });
  const { page, setPage, totalPages, paginatedItems, totalItems, pageSize } = usePagination(visibleOrders, 10);
  // Product value / customisation / GST of each order on this page and the open one.
  const splitGoods = useGoodsSplitter([
    ...paginatedItems.flatMap((o) => o.order_items?.map((i) => i.product_id) ?? []),
    ...(selectedOrder?.order_items?.map((i) => i.product_id) ?? []),
  ]);

  // Notifications point at a boutique's part of an order (vendor_order id);
  // this list shows whole orders, so either id finds the row.
  useFocusTarget({
    items: orders,
    ready: !loading,
    getId: (o) => o.id,
    matches: (o, id) => o.id === id || !!o.order_items?.some((i) => i.vendor_order_id === id),
    reveal: (o) => {
      const tab = STATUS_TABS.some((t) => t.key === o.order_status) ? (o.order_status as typeof statusTab) : "all";
      setSearchQuery("");
      setVendorFilter(null);
      setPaymentFilter("all");
      setStatusTab(tab);
      if (tab !== "all") markSeen(tab);
    },
    visibleItems: visibleOrders,
    pageSize,
    setPage,
    onMissing: () => toast.error("That order is no longer in the orders list."),
  });

  const getOrderStatusColor = (status: string) => {
    switch (status) {
      case "pending":
        return "secondary";
      case "confirmed":
        return "default";
      case "processing":
        return "default";
      case "shipped":
        return "default";
      case "delivered":
        return "default";
      case "cancelled":
        return "destructive";
      default:
        return "secondary";
    }
  };

  const getPaymentStatusColor = (status: string) => {
    switch (status) {
      case "paid":
        return "default";
      case "pending":
        return "secondary";
      case "failed":
        return "destructive";
      case "refunded":
        return "secondary";
      default:
        return "secondary";
    }
  };

  // A cancelled Cash on Delivery order keeps payment_status "pending" in the
  // database, but no cash will ever be collected - say so instead of
  // "pending".
  const paymentLabel = (o: Pick<Order, "order_status" | "payment_status" | "payment_method">) =>
    o.order_status === "cancelled" && o.payment_status === "pending" && o.payment_method === "cod"
      ? "not collected"
      : o.payment_status;

  const openOrderDetails = (order: Order) => {
    setSelectedOrder(order);
    setIsViewDialogOpen(true);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <NdrQueue />
      <Card>
      <div className="p-6 border-b border-border space-y-4">
        <div className="flex flex-row items-center justify-between flex-wrap gap-3">
          <div>
            <h3 className="text-lg font-semibold">Orders</h3>
            <p className="text-sm text-muted-foreground">
              Manage and track customer orders
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <Input
              placeholder="Search by order ID, customer, email, product or SKU..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-72"
            />
            <VendorFilterSelect value={vendorFilter} onChange={setVendorFilter} />
            <Select value={paymentFilter} onValueChange={(v) => setPaymentFilter(v as typeof paymentFilter)}>
              <SelectTrigger className="w-40">
                <SelectValue placeholder="Payment status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Payments</SelectItem>
                <SelectItem value="paid">Paid</SelectItem>
                <SelectItem value="pending">Payment Pending</SelectItem>
                <SelectItem value="failed">Failed</SelectItem>
                <SelectItem value="refunded">Refunded</SelectItem>
              </SelectContent>
            </Select>
            {(searchQuery || vendorFilter || paymentFilter !== "all" || statusTab !== "all") && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSearchQuery("");
                  setVendorFilter(null);
                  setPaymentFilter("all");
                  setStatusTab("all");
                }}
              >
                Clear filters
              </Button>
            )}
          </div>
        </div>

        <Tabs
          value={statusTab}
          onValueChange={(v) => {
            setStatusTab(v as typeof statusTab);
            if (v !== "all") markSeen(v);
          }}
        >
          <TabsList className="flex flex-wrap h-auto w-full justify-start gap-1">
            {STATUS_TABS.map((t) => (
              <TabsTrigger key={t.key} value={t.key} className="gap-1.5">
                {t.label}
                <Badge variant="secondary" className="h-5 min-w-5 px-1 text-xs">
                  {statusCounts[t.key]}
                </Badge>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>

      <CardContent className="p-0">
        {statusTab === "unpaid" && (
          <p className="mx-4 mt-4 rounded-md border border-border bg-muted/40 p-3 text-sm text-muted-foreground">
            Online checkouts where the payment didn't go through. They aren't orders: boutiques, the warehouse and the
            customer's order list don't show them, and each one is released automatically - stock put back - once
            Razorpay confirms no payment came in (straight away when the customer closes the payment window, or after 30
            minutes).
          </p>
        )}
        {visibleOrders.length === 0 ? (
          <div className="text-center py-12">
            <ShoppingCart className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
            <h3 className="text-lg font-medium mb-2">
              {orders.length === 0 ? "No orders yet" : "No orders match these filters"}
            </h3>
            <p className="text-muted-foreground">
              {orders.length === 0
                ? "Orders will appear here when customers make purchases"
                : "Try a different search term, status, or vendor"}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12">#</TableHead>
                  <TableHead>Order ID</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Boutique</TableHead>
                  <TableHead>Items</TableHead>
                  <TableHead>Listing type</TableHead>
                  <TableHead>Ship-by date</TableHead>
                  <TableHead>Total</TableHead>
                  <TableHead>Payment</TableHead>
                  <TableHead>Status</TableHead>
                  <RecordDateHeads />
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedItems.map((order, idx) => {
                  const parts = orderParts(order);
                  return (
                  <TableRow key={order.id} data-focus-id={order.id}>
                    {/* Newest first, so counted from the bottom of the list:
                        the oldest order is 1 (client, 10 Dec 2026). */}
                    <TableCell className="text-sm text-muted-foreground">{totalItems - ((page - 1) * pageSize + idx)}</TableCell>
                    <TableCell className="whitespace-nowrap font-mono text-sm">{orderRef(order.id)}</TableCell>
                    <TableCell className="text-sm">
                      {formatDate(new Date(order.created_at))}
                    </TableCell>
                    <TableCell>
                      <div>
                        <p className="font-medium">{order.customer_name}</p>
                        <p className="text-xs text-muted-foreground">
                          {order.customer_email}
                        </p>
                      </div>
                    </TableCell>
                    {/* One line per boutique part, the same order in all three columns (A13.1). */}
                    <TableCell className="text-xs">
                      <PartLines parts={parts} render={(p) => p.boutique} />
                    </TableCell>
                    <TableCell>
                      {order.order_items && order.order_items.length > 0 ? (
                        <div className="text-xs space-y-0.5">
                          <div className="font-medium">
                            {order.order_items[0].product_title}
                            <span className="text-muted-foreground"> × {order.order_items[0].quantity}</span>
                          </div>
                          {order.order_items[0].sku && (
                            <div className="font-mono text-muted-foreground">SKU: {order.order_items[0].sku}</div>
                          )}
                          {order.order_items.length > 1 && (
                            <div className="text-muted-foreground">
                              +{order.order_items.length - 1} more item{order.order_items.length > 2 ? "s" : ""}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">No items</span>
                      )}
                    </TableCell>
                    <TableCell className="text-xs">
                      <PartLines parts={parts} render={(p) => p.listingType} />
                    </TableCell>
                    <TableCell className="text-xs whitespace-nowrap">
                      <PartLines parts={parts} render={(p) => (p.shipBy ? formatDate(p.shipBy) : "—")} />
                    </TableCell>
                    <TableCell className="font-medium">
                      {formatMoney(order.total)}
                      {(() => {
                        const split = splitGoods(order.order_items, order);
                        return split ? (
                          <div className="mt-0.5 space-y-0.5 text-xs font-normal text-muted-foreground">
                            <GoodsSplitRows split={split} compact labelClassName="" />
                          </div>
                        ) : null;
                      })()}
                      {order.discount_amount > 0 && (
                        <div className={`text-xs font-normal ${MINUS_AMOUNT}`}>
                          -{formatMoney(order.discount_amount)}{order.discount_code && ` (${order.discount_code})`}
                        </div>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col gap-1">
                        <Badge
                          variant={getPaymentStatusColor(order.payment_status) as any}
                        >
                          {paymentLabel(order)}
                        </Badge>
                        <span className="text-xs text-muted-foreground">
                          {paymentModeName(order)}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>
                      {/* Shown only - the status follows the order's own
                          steps (accept, ship, delivery, cancel), not a
                          hand-picked value (client, 27 Nov 2026). */}
                      <Badge
                        variant={getOrderStatusColor(order.order_status) as BadgeProps["variant"]}
                        className="capitalize whitespace-nowrap"
                      >
                        {order.order_status.replace(/_/g, " ")}
                      </Badge>
                    </TableCell>
                    <RecordDateCells created={order.created_at} updated={order.updated_at} />
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => openOrderDetails(order)}
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                        {/* Nothing happens to a cancelled order any more. */}
                        {order.payment_status === "pending" && order.order_status !== "cancelled" && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => updatePaymentStatus(order.id, "paid")}
                            >
                              Mark Paid
                            </Button>
                          )}
                      </div>
                    </TableCell>
                  </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
        <div className="px-6 pb-6">
          <PaginationBar page={page} totalPages={totalPages} onPageChange={setPage} totalItems={totalItems} pageSize={pageSize} />
        </div>
      </CardContent>

      {/* Order Details Dialog */}
      <Dialog open={isViewDialogOpen} onOpenChange={setIsViewDialogOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Order Details</DialogTitle>
            <DialogDescription>
              {selectedOrder && `Order ${orderRef(selectedOrder.id)}`}
            </DialogDescription>
          </DialogHeader>
          {selectedOrder && (
            <ScrollArea className="max-h-[70vh]">
              <div className="space-y-6">
                {/* Order Info */}
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-sm text-muted-foreground">Order Date</p>
                    <p className="font-medium">
                      {formatDateTime(new Date(selectedOrder.created_at))}
                    </p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Status</p>
                    <Badge
                      variant={getOrderStatusColor(selectedOrder.order_status) as any}
                    >
                      {selectedOrder.order_status}
                    </Badge>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Payment Status</p>
                    <Badge
                      variant={getPaymentStatusColor(selectedOrder.payment_status) as any}
                    >
                      {paymentLabel(selectedOrder)}
                    </Badge>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Payment Method</p>
                    <p className="font-medium">
                      {paymentModeName(selectedOrder)}
                      {Number(selectedOrder.wallet_amount) > 0 && selectedOrder.payment_method !== "wallet" && (
                        <span className="block text-xs font-normal text-muted-foreground">
                          + {formatMoney(selectedOrder.wallet_amount)} from AllBoutiqs wallet
                        </span>
                      )}
                    </p>
                  </div>
                </div>

                <Separator />

                {/* Customer Info */}
                <div>
                  <h4 className="font-medium mb-3 flex items-center gap-2">
                    <User className="h-4 w-4" />
                    Customer Information
                  </h4>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="flex items-center gap-2">
                      <User className="h-4 w-4 text-muted-foreground" />
                      <span>{selectedOrder.customer_name}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Mail className="h-4 w-4 text-muted-foreground" />
                      <span>{selectedOrder.customer_email}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Phone className="h-4 w-4 text-muted-foreground" />
                      <span>{selectedOrder.customer_phone}</span>
                    </div>
                  </div>
                </div>

                <Separator />

                {/* Shipping Address */}
                <div>
                  <h4 className="font-medium mb-3 flex items-center gap-2">
                    <MapPin className="h-4 w-4" />
                    Shipping Address
                  </h4>
                  <div className="p-3 bg-muted rounded-lg text-sm">
                    <p>{selectedOrder.shipping_address.address_line1}</p>
                    {selectedOrder.shipping_address.address_line2 && (
                      <p>{selectedOrder.shipping_address.address_line2}</p>
                    )}
                    <p>
                      {selectedOrder.shipping_address.city},{" "}
                      {selectedOrder.shipping_address.state}{" "}
                      {selectedOrder.shipping_address.pincode}
                    </p>
                    <p>{selectedOrder.shipping_address.country}</p>
                  </div>
                </div>

                <Separator />

                {/* Order Items */}
                <div>
                  <h4 className="font-medium mb-3 flex items-center gap-2">
                    <Package className="h-4 w-4" />
                    Order Items
                  </h4>
                  <div className="space-y-3">
                    {selectedOrder.order_items?.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between p-3 border border-border rounded-lg"
                      >
                        <div>
                          <p className="font-medium">{item.product_title}</p>
                          {itemOptionsLabel(item) && (
                            <p className="text-sm text-muted-foreground">{itemOptionsLabel(item)}</p>
                          )}
                          <p className="text-xs font-mono text-muted-foreground mt-1">
                            SKU: {item.sku || "not set"}
                          </p>
                          <MadeToOrderBadge madeToOrder={item.made_to_order} soldOutTerms={item.sold_out_terms} showDays className="mt-2" />
                          {item.customisation && <CustomisationDetails customisation={item.customisation} showDays className="mt-2" />}
                        </div>
                        <div className="text-right">
                          <p className="font-medium">
                            {formatMoney(item.price)} × {item.quantity}
                          </p>
                          <p className="text-sm text-muted-foreground">
                            {formatMoney((item.price * item.quantity))}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <Separator />

                {/* Fulfillment - real courier shipment per vendor */}
                <div>
                  <h4 className="font-medium mb-3 flex items-center gap-2">
                    <Package className="h-4 w-4" />
                    Fulfillment
                  </h4>
                  <OrderFulfillmentSection order={selectedOrder} />
                </div>

                <Separator />

                {/* Order Summary */}
                <div className="space-y-2">
                  {(() => {
                    const split = splitGoods(selectedOrder.order_items, selectedOrder);
                    return split ? (
                      <GoodsSplitRows split={split} className="flex justify-between" />
                    ) : (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Subtotal</span>
                        <span>{formatMoney(selectedOrder.subtotal)}</span>
                      </div>
                    );
                  })()}
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Shipping</span>
                    <span>{formatMoney(selectedOrder.shipping_cost)}</span>
                  </div>
                  {selectedOrder.discount_amount > 0 && (
                    <div className={`flex justify-between ${MINUS_AMOUNT}`}>
                      <span>
                        Discount{selectedOrder.discount_code && ` (${selectedOrder.discount_code})`}
                      </span>
                      <span>-{formatMoney(selectedOrder.discount_amount)}</span>
                    </div>
                  )}
                  {Number(selectedOrder.cod_charge) > 0 && (
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Cash on Delivery fee (incl. GST)</span>
                      <span>{formatMoney(selectedOrder.cod_charge)}</span>
                    </div>
                  )}
                  <Separator />
                  <div className="flex justify-between font-medium text-lg">
                    <span>Total</span>
                    <span>{formatMoney(selectedOrder.total)}</span>
                  </div>
                  {Number(selectedOrder.wallet_amount) > 0 && (
                    <div className="flex justify-between text-sm text-muted-foreground">
                      <span>Paid from customer's wallet</span>
                      <span>{formatMoney(selectedOrder.wallet_amount)}</span>
                    </div>
                  )}
                </div>

                {selectedOrder.notes && (
                  <>
                    <Separator />
                    <div>
                      <h4 className="font-medium mb-2">Order Notes</h4>
                      <p className="text-sm text-muted-foreground p-3 bg-muted rounded-lg">
                        {selectedOrder.notes}
                      </p>
                    </div>
                  </>
                )}
              </div>
            </ScrollArea>
          )}
        </DialogContent>
      </Dialog>
      </Card>
    </div>
  );
}
