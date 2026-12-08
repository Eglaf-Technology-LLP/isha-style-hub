import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { usePagination } from "@/hooks/usePagination";
import { PaginationBar } from "@/components/PaginationBar";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useUrlTab } from "@/hooks/useDeepLink";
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
import {
  Wallet,
  Loader2,
  CheckCircle,
  XCircle,
  RotateCcw,
  AlertCircle,
  History,
  Scale,
} from "lucide-react";
import { usePayments, Payment } from "@/hooks/usePayments";
import { AdminMoneySummary } from "@/components/admin/AdminMoneySummary";
import { useRefunds } from "@/hooks/useRefunds";
import { VendorFilterSelect } from "./VendorFilterSelect";
import { RefundHistory } from "@/components/RefundHistory";
import { VendorOrderDetailsDialog } from "./VendorOrderDetailsDialog";
import { formatDate, formatTime } from "@/lib/dates";
import { formatMoney, orderRef } from "@/lib/format";
import { paymentModeName } from "@/lib/paymentMode";
import { RecordDateCells, RecordDateHeads } from "@/components/RecordDates";

interface PaymentManagementProps {
  isAdmin: boolean;
}

export function PaymentManagement({ isAdmin }: PaymentManagementProps) {
  const {
    payments,
    loading,
    markPaymentComplete,
    markPaymentFailed,
    processRefund,
  } = usePayments(isAdmin);

  const [refundDialogOpen, setRefundDialogOpen] = useState(false);
  const [selectedPayment, setSelectedPayment] = useState<Payment | null>(null);
  const [refundAmount, setRefundAmount] = useState("");
  const [refundReason, setRefundReason] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [vendorFilter, setVendorFilter] = useState<string | null>(null);
  // Two tabs (user, 8 Dec 2026): the payments list, and every money figure.
  // The list is the default: /admin?tab=payments links (late payments) open it.
  const [urlSub, setSub] = useUrlTab("history", "sub");
  const sub = urlSub === "summary" ? "summary" : "history";

  const { refunds: selectedPaymentRefunds } = useRefunds(selectedPayment?.order_id);
  const hasRefundInFlight = selectedPaymentRefunds.some(
    (r) => r.status === "initiated" || r.status === "processing"
  );

  const visiblePayments = vendorFilter
    ? payments.filter((p) =>
        p.order?.order_items?.some((i) => i.vendor_id === vendorFilter)
      )
    : payments;
  const { page, setPage, totalPages, paginatedItems, totalItems, pageSize } = usePagination(visiblePayments, 10);

  const getStatusBadge = (status: Payment["payment_status"]) => {
    switch (status) {
      case "paid":
        return <Badge variant="default">Paid</Badge>;
      case "pending":
        return <Badge variant="secondary">Pending</Badge>;
      case "failed":
        return <Badge variant="destructive">Failed</Badge>;
      case "refunded":
        return <Badge variant="secondary">Refunded</Badge>;
      case "partially_refunded":
        return <Badge variant="secondary">Partial Refund</Badge>;
      default:
        return <Badge variant="secondary">{status}</Badge>;
    }
  };

  const openRefundDialog = (payment: Payment) => {
    setSelectedPayment(payment);
    setRefundAmount(String(payment.amount - payment.refund_amount));
    setRefundReason("");
    setRefundDialogOpen(true);
  };

  const handleRefund = async () => {
    if (!selectedPayment || !refundAmount || !refundReason) return;

    setIsProcessing(true);
    const result = await processRefund(
      selectedPayment.id,
      parseFloat(refundAmount),
      refundReason
    );
    setIsProcessing(false);

    if (result) {
      setRefundDialogOpen(false);
      setSelectedPayment(null);
      setRefundAmount("");
      setRefundReason("");
    }
  };

  const handleMarkComplete = async (paymentId: string) => {
    setIsProcessing(true);
    await markPaymentComplete(paymentId);
    setIsProcessing(false);
  };

  const handleMarkFailed = async (paymentId: string) => {
    setIsProcessing(true);
    await markPaymentFailed(paymentId);
    setIsProcessing(false);
  };

  return (
    <Tabs value={sub} onValueChange={setSub} className="space-y-4">
      <TabsList className="flex flex-wrap h-auto justify-start gap-1">
        <TabsTrigger value="history" className="gap-1.5">
          <History className="h-4 w-4" /> Payment history
          {!loading && (
            <Badge variant="secondary" className="h-5 min-w-5 px-1 text-xs justify-center">
              {payments.length}
            </Badge>
          )}
        </TabsTrigger>
        <TabsTrigger value="summary" className="gap-1.5">
          <Scale className="h-4 w-4" /> Money summary
        </TabsTrigger>
      </TabsList>

      {/* Every money figure, each with its sum, and the money check */}
      <TabsContent value="summary" className="mt-0">
        <AdminMoneySummary isAdmin={isAdmin} />
      </TabsContent>

      {/* Payments Table */}
      <TabsContent value="history" className="mt-0">
      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      ) : (
      <Card>
        <div className="flex flex-row items-center justify-between p-6 border-b border-border flex-wrap gap-3">
          <div>
            <h3 className="text-lg font-semibold">Payment History</h3>
            <p className="text-sm text-muted-foreground">
              View and manage all payments
            </p>
          </div>
          <VendorFilterSelect value={vendorFilter} onChange={setVendorFilter} />
        </div>

        <CardContent className="p-0">
          {visiblePayments.length === 0 ? (
            <div className="text-center py-12">
              <Wallet className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
              <h3 className="text-lg font-medium mb-2">
                {payments.length === 0 ? "No payments yet" : "No payments for this vendor"}
              </h3>
              <p className="text-muted-foreground">
                {payments.length === 0
                  ? "Payments will appear here when orders are placed"
                  : "Try selecting a different vendor"}
              </p>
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
                    <TableHead>Method</TableHead>
                    <TableHead>Amount</TableHead>
                    <TableHead>Status</TableHead>
                    <RecordDateHeads />
                    <TableHead>Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedItems.map((payment, idx) => (
                    <TableRow key={payment.id}>
                      <TableCell className="text-sm text-muted-foreground">{(page - 1) * pageSize + idx + 1}</TableCell>
                      <TableCell className="text-sm">
                        {formatDate(new Date(payment.created_at))}
                        <br />
                        <span className="text-xs text-muted-foreground">
                          {formatTime(new Date(payment.created_at))}
                        </span>
                      </TableCell>
                      <TableCell className="font-mono text-sm">
                        {orderRef(payment.order_id)}
                      </TableCell>
                      <TableCell>
                        <div>
                          <p className="font-medium">
                            {payment.order?.customer_name || "N/A"}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {payment.order?.customer_email}
                          </p>
                        </div>
                      </TableCell>
                      <TableCell className="text-xs">
                        {paymentModeName({ payment_method: payment.payment_method, paid_via: payment.order?.paid_via })}
                      </TableCell>
                      <TableCell>
                        <div>
                          <p className="font-medium">
                            {formatMoney(payment.amount)}
                          </p>
                          {/* Card + wallet: this row is the card part only. */}
                          {payment.payment_method === "razorpay" && payment.walletPaid > 0 && (
                            <p className="text-xs text-muted-foreground">
                              + Wallet: {formatMoney(payment.walletPaid)} (order {formatMoney(payment.order?.total)})
                            </p>
                          )}
                          {!!payment.gateway_fee && (
                            <p className="text-xs text-muted-foreground">
                              Gateway fee{payment.payment_status === "refunded" ? " (Razorpay kept it)" : ""}:{" "}
                              {formatMoney(payment.gateway_fee)}
                            </p>
                          )}
                          {payment.refund_amount > 0 && (
                            <p className="text-xs text-muted-foreground">
                              Refunded to card / UPI: {formatMoney(payment.refund_amount)}
                            </p>
                          )}
                          {payment.walletRefunded > 0 && (
                            <p className="text-xs text-muted-foreground">
                              Refunded to wallet: {formatMoney(payment.walletRefunded)}
                            </p>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        {getStatusBadge(payment.payment_status)}
                        {payment.order?.order_status === "cancelled" && (
                          <p className="text-xs text-muted-foreground mt-1">Order cancelled</p>
                        )}
                      </TableCell>
                      <RecordDateCells created={payment.created_at} updated={payment.updated_at} />
                      <TableCell>
                        <div className="flex items-center gap-1 flex-wrap">
                          {payment.vendorOrderIds.map((vendorOrderId) => (
                            <VendorOrderDetailsDialog key={vendorOrderId} vendorOrderId={vendorOrderId} triggerLabel="View" />
                          ))}
                          {payment.payment_status === "pending" && (
                            <>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => handleMarkComplete(payment.id)}
                                disabled={isProcessing}
                                title="Mark as Completed"
                              >
                                <CheckCircle className="h-4 w-4 text-green-500" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => handleMarkFailed(payment.id)}
                                disabled={isProcessing}
                                title="Mark as Failed"
                              >
                                <XCircle className="h-4 w-4 text-destructive" />
                              </Button>
                            </>
                          )}
                          {payment.payment_status === "paid" &&
                            payment.refund_amount < payment.amount && (
                              <Dialog
                                open={
                                  refundDialogOpen &&
                                  selectedPayment?.id === payment.id
                                }
                                onOpenChange={(open) => {
                                  if (!open) {
                                    setRefundDialogOpen(false);
                                    setSelectedPayment(null);
                                  }
                                }}
                              >
                                <DialogTrigger asChild>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => openRefundDialog(payment)}
                                    title="Process Refund"
                                  >
                                    <RotateCcw className="h-4 w-4" />
                                  </Button>
                                </DialogTrigger>
                                <DialogContent>
                                  <DialogHeader>
                                    <DialogTitle>Process Refund</DialogTitle>
                                    <DialogDescription>
                                      Refund payment for order {orderRef(payment.order_id)}
                                    </DialogDescription>
                                  </DialogHeader>
                                  <div className="space-y-4 mt-4">
                                    <div className="p-4 bg-muted rounded-lg">
                                      <p className="text-sm">
                                        <strong>Original Amount:</strong> {formatMoney(payment.amount)}
                                      </p>
                                      {payment.refund_amount > 0 && (
                                        <p className="text-sm">
                                          <strong>Already Refunded:</strong> {formatMoney(payment.refund_amount)}
                                        </p>
                                      )}
                                      <p className="text-sm">
                                        <strong>Available for Refund:</strong>{" "}
                                        {formatMoney(payment.amount - payment.refund_amount)}
                                      </p>
                                    </div>
                                    {selectedPaymentRefunds.length > 0 && (
                                      <div className="space-y-2">
                                        <Label>Refund History</Label>
                                        <RefundHistory orderId={payment.order_id} />
                                      </div>
                                    )}
                                    {hasRefundInFlight ? (
                                      <div className="flex items-center gap-2 p-3 bg-muted text-muted-foreground rounded-lg text-sm">
                                        <AlertCircle className="h-4 w-4 flex-shrink-0" />
                                        <p>
                                          A refund is already submitted to Razorpay and still
                                          processing for this payment. Wait for it to complete
                                          before submitting another.
                                        </p>
                                      </div>
                                    ) : (
                                      <>
                                        <div className="space-y-2">
                                          <Label>Refund Amount (₹)</Label>
                                          <Input
                                            type="number"
                                            min="0.01"
                                            max={payment.amount - payment.refund_amount}
                                            step="0.01"
                                            value={refundAmount}
                                            onChange={(e) =>
                                              setRefundAmount(e.target.value)
                                            }
                                          />
                                        </div>
                                        <div className="space-y-2">
                                          <Label>Reason for Refund *</Label>
                                          <Textarea
                                            placeholder="Enter the reason for this refund..."
                                            value={refundReason}
                                            onChange={(e) =>
                                              setRefundReason(e.target.value)
                                            }
                                            rows={3}
                                          />
                                        </div>
                                        <div className="flex items-center gap-2 p-3 bg-destructive/10 text-destructive rounded-lg text-sm">
                                          <AlertCircle className="h-4 w-4 flex-shrink-0" />
                                          <p>
                                            This submits a real refund to Razorpay and cannot be
                                            undone. It can take several days for the amount to
                                            reflect in the customer's bank account.
                                          </p>
                                        </div>
                                      </>
                                    )}
                                    <div className="flex justify-end gap-3">
                                      <Button
                                        variant="outline"
                                        onClick={() => setRefundDialogOpen(false)}
                                      >
                                        Cancel
                                      </Button>
                                      {!hasRefundInFlight && (
                                        <Button
                                          variant="destructive"
                                          onClick={handleRefund}
                                          disabled={
                                            isProcessing ||
                                            !refundAmount ||
                                            !refundReason
                                          }
                                        >
                                          {isProcessing && (
                                            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                                          )}
                                          Process Refund
                                        </Button>
                                      )}
                                    </div>
                                  </div>
                                </DialogContent>
                              </Dialog>
                            )}
                          {payment.transaction_id && (
                            <span
                              className="text-xs text-muted-foreground ml-2"
                              title={`Transaction ID: ${payment.transaction_id}`}
                            >
                              #{payment.transaction_id.slice(0, 8)}
                            </span>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          <PaginationBar page={page} totalPages={totalPages} onPageChange={setPage} totalItems={totalItems} pageSize={pageSize} />
        </CardContent>
      </Card>
      )}
      </TabsContent>
    </Tabs>
  );
}
