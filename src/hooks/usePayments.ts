import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { invokeEdgeFunction } from "@/lib/invokeEdgeFunction";
import { formatMoney } from "@/lib/format";

export interface Payment {
  id: string;
  order_id: string;
  amount: number;
  payment_method: string;
  payment_status: "pending" | "paid" | "failed" | "refunded" | "partially_refunded";
  transaction_id: string | null;
  refund_amount: number;
  refund_reason: string | null;
  gateway_fee: number | null;
  gateway_tax: number | null;
  metadata: Record<string, any>;
  created_at: string;
  updated_at: string;
  order?: {
    id: string;
    customer_name: string;
    customer_email: string;
    total: number;
    order_status: string;
    // How it was paid online (UPI, card, ...) - see src/lib/paymentMode.ts.
    paid_via?: string | null;
    order_items?: { vendor_id: string | null; vendor_order_id: string | null }[];
  };
  // Every distinct vendor_order_id this payment's order touches - almost
  // always one, but a multi-vendor checkout is one payment covering
  // several vendor_orders. Used to link to the full order/shipment
  // breakdown per vendor_order, same as the Cancelled/Returns lists.
  vendorOrderIds: string[];
  // From the wallet ledger: the part of the order paid from the wallet (a
  // card payment row is only the card part) and what went back to the
  // wallet on a cancellation or return.
  walletPaid: number;
  walletRefunded: number;
}

export interface PaymentFormData {
  order_id: string;
  amount: number;
  payment_method: string;
  transaction_id?: string;
}

export function usePayments(isAdmin: boolean = false) {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (isAdmin) {
      fetchPayments();
    } else {
      setLoading(false);
    }
  }, [isAdmin]);

  const fetchPayments = async () => {
    try {
      const { data, error } = await supabase
        .from("payments")
        // orders(*): paid_via exists only from migration 20261124100000 on.
        .select(`
          *,
          order:orders(*, order_items(vendor_id, vendor_order_id))
        `)
        .order("created_at", { ascending: false });

      if (error) throw error;

      // Small ledger, admins can read all of it.
      const { data: walletRows, error: walletError } = await supabase
        .from("wallet_transactions")
        .select("order_id, kind, amount")
        .in("kind", ["order_payment", "order_payment_released", "cancellation_refund", "return_refund"])
        .not("order_id", "is", null);
      if (walletError) throw walletError;
      const walletByOrder = new Map<string, { paid: number; refunded: number }>();
      (walletRows ?? []).forEach((w) => {
        const entry = walletByOrder.get(w.order_id!) ?? { paid: 0, refunded: 0 };
        const amount = Number(w.amount);
        if (w.kind === "order_payment" || w.kind === "order_payment_released") entry.paid -= amount;
        else entry.refunded += amount;
        walletByOrder.set(w.order_id!, entry);
      });
      const r2 = (n: number) => Math.round(n * 100) / 100;

      const typedPayments: Payment[] = (data || []).map(p => {
        const order = Array.isArray(p.order) ? p.order[0] : p.order;
        return {
          ...p,
          payment_status: p.payment_status as Payment["payment_status"],
          metadata: (p.metadata as Record<string, any>) || {},
          order,
          vendorOrderIds: [
            ...new Set(
              ((order?.order_items ?? []) as { vendor_order_id: string | null }[])
                .map((i) => i.vendor_order_id)
                .filter((v): v is string => !!v),
            ),
          ],
          walletPaid: r2(walletByOrder.get(p.order_id)?.paid ?? 0),
          walletRefunded: r2(walletByOrder.get(p.order_id)?.refunded ?? 0),
        };
      });

      setPayments(typedPayments);
    } catch (error: any) {
      console.error("Error fetching payments:", error);
      toast.error("Failed to fetch payments");
    } finally {
      setLoading(false);
    }
  };

  const createPayment = async (paymentData: PaymentFormData): Promise<Payment | null> => {
    try {
      const { data, error } = await supabase
        .from("payments")
        .insert({
          order_id: paymentData.order_id,
          amount: paymentData.amount,
          payment_method: paymentData.payment_method,
          payment_status: "pending",
          transaction_id: paymentData.transaction_id || null,
        })
        .select(`
          *,
          order:orders(id, customer_name, customer_email, total, order_status)
        `)
        .single();

      if (error) throw error;

      const newPayment: Payment = {
        ...data,
        payment_status: data.payment_status as Payment["payment_status"],
        metadata: (data.metadata as Record<string, any>) || {},
        order: Array.isArray(data.order) ? data.order[0] : data.order,
        vendorOrderIds: [],
        walletPaid: 0,
        walletRefunded: 0,
      };

      setPayments((prev) => [newPayment, ...prev]);
      toast.success("Payment recorded");
      return newPayment;
    } catch (error: any) {
      console.error("Error creating payment:", error);
      toast.error(error.message || "Failed to record payment");
      return null;
    }
  };

  const markPaymentComplete = async (
    id: string,
    transactionId?: string
  ): Promise<boolean> => {
    try {
      const updateData: any = {
        payment_status: "paid",
      };
      
      if (transactionId) {
        updateData.transaction_id = transactionId;
      }

      const { error } = await supabase
        .from("payments")
        .update(updateData)
        .eq("id", id);

      if (error) throw error;

      // Also update the order payment status
      const payment = payments.find(p => p.id === id);
      if (payment) {
        await supabase
          .from("orders")
          .update({ payment_status: "paid" })
          .eq("id", payment.order_id);
      }

      await fetchPayments();
      toast.success("Payment marked as completed");
      return true;
    } catch (error: any) {
      console.error("Error completing payment:", error);
      toast.error(error.message || "Failed to update payment");
      return false;
    }
  };

  const markPaymentFailed = async (id: string): Promise<boolean> => {
    try {
      const { error } = await supabase
        .from("payments")
        .update({ payment_status: "failed" })
        .eq("id", id);

      if (error) throw error;

      // Also update the order payment status
      const payment = payments.find(p => p.id === id);
      if (payment) {
        await supabase
          .from("orders")
          .update({ payment_status: "failed" })
          .eq("id", payment.order_id);
      }

      await fetchPayments();
      toast.success("Payment marked as failed");
      return true;
    } catch (error: any) {
      console.error("Error marking payment failed:", error);
      toast.error(error.message || "Failed to update payment");
      return false;
    }
  };

  // Calls the real Razorpay refund API via create-razorpay-refund - this
  // used to only write payments.refund_amount/orders.payment_status
  // directly, which recorded a refund locally without ever actually
  // returning money to the customer. Real refund attempts (success or
  // failure) now live in the `refunds` table (see useRefunds below).
  const processRefund = async (
    id: string,
    refundAmount: number,
    reason: string
  ): Promise<boolean> => {
    const payment = payments.find(p => p.id === id);
    if (!payment) {
      toast.error("Payment not found");
      return false;
    }

    const { errorMessage } = await invokeEdgeFunction("create-razorpay-refund", {
      order_id: payment.order_id,
      amount: refundAmount,
      reason,
    });

    if (errorMessage) {
      toast.error(errorMessage);
      return false;
    }

    await fetchPayments();
    toast.success(`${formatMoney(refundAmount)} refund submitted to Razorpay`);
    return true;
  };

  const getPaymentsByOrder = (orderId: string): Payment[] => {
    return payments.filter(p => p.order_id === orderId);
  };

  return {
    payments,
    loading,
    createPayment,
    markPaymentComplete,
    markPaymentFailed,
    processRefund,
    getPaymentsByOrder,
    refetch: fetchPayments,
  };
}
