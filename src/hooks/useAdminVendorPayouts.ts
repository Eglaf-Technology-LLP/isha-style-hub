import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { invokeEdgeFunction } from "@/lib/invokeEdgeFunction";
import { toast } from "sonner";

export interface AdminVendorPayout {
  id: string;
  vendorId: string;
  vendorName: string;
  periodStart: string;
  periodEnd: string;
  grossSales: number;
  commissionAmount: number;
  netPayable: number;
  status: string;
  paidAt: string | null;
  paymentReference: string | null;
  // Proof of the bank transfer (payout-proofs bucket).
  paymentProofPath: string | null;
  // The weekly payout day it was prepared for.
  payoutDate: string | null;
  createdAt: string;
  updatedAt: string;
  orderCount: number;
  bankLast4: string | null;
  failureReason: string | null;
  // RazorpayX: how it was sent and where it is.
  method: string;
  rzpxStatus: string | null;
  rzpxError: string | null;
  rzpxMode: string | null;
}

const unwrapOne = <T,>(value: T | T[] | null | undefined): T | null =>
  Array.isArray(value) ? (value[0] ?? null) : (value ?? null);

// The admin side of the payout ledger - generating a run and marking one
// paid both write through here. RLS on vendor_payouts already restricts
// writes to admins ("Admins manage payouts"), so the mark-paid update goes
// straight through the regular client rather than needing its own function.
export function useAdminVendorPayouts(isAdmin: boolean) {
  const [payouts, setPayouts] = useState<AdminVendorPayout[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    if (isAdmin) {
      fetchPayouts();
    } else {
      setLoading(false);
    }
  }, [isAdmin]);

  const fetchPayouts = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from("vendor_payouts")
        .select("*, vendor:vendors(name)")
        .order("created_at", { ascending: false });
      if (error) throw error;

      setPayouts(
        (data ?? []).map((p) => ({
          id: p.id,
          vendorId: p.vendor_id,
          vendorName: unwrapOne(p.vendor)?.name ?? "Unknown vendor",
          periodStart: p.period_start,
          periodEnd: p.period_end,
          grossSales: Number(p.gross_sales),
          commissionAmount: Number(p.commission_amount),
          netPayable: Number(p.net_payable),
          status: p.status,
          paidAt: p.paid_at,
          paymentReference: p.payment_reference,
          paymentProofPath: p.payment_proof_path,
          payoutDate: p.payout_date,
          createdAt: p.created_at,
          updatedAt: p.updated_at,
          orderCount: p.order_count,
          bankLast4: p.bank_account_last4,
          failureReason: p.failure_reason,
          method: p.method,
          rzpxStatus: p.rzpx_status,
          rzpxError: p.rzpx_error,
          rzpxMode: p.rzpx_mode,
        })),
      );
    } catch (error) {
      console.error("Error fetching vendor payouts:", error);
      toast.error("Failed to load vendor payouts");
    } finally {
      setLoading(false);
    }
  };

  const generatePayouts = async () => {
    setGenerating(true);
    const { data, errorMessage } = await invokeEdgeFunction<{
      created: { vendor_name: string; net_payable: number }[];
      skipped: { vendor_name: string; reason: string }[];
    }>("generate-vendor-payouts", {});
    setGenerating(false);

    if (errorMessage) {
      toast.error(errorMessage);
      return;
    }

    const createdCount = data?.created.length ?? 0;
    const held = (data?.skipped ?? []).filter((s) => s.reason.includes("on hold") || s.reason.includes("kept in queue"));
    if (createdCount === 0) {
      toast.info("Nothing new to pay out for this period.");
    } else {
      toast.success(`Generated ${createdCount} vendor payout${createdCount > 1 ? "s" : ""}.`);
    }
    if (held.length > 0) {
      toast.info("Not included in this run:", {
        description: held.map((s) => `${s.vendor_name}: ${s.reason}`).join(" • "),
        duration: 10000,
      });
    }
    await fetchPayouts();
  };

  // Paid by hand: the DB requires the UTR and the uploaded proof, then
  // emails and notifies the boutique.
  const markPaid = async (payoutId: string, paymentReference: string, proofPath: string) => {
    const { error } = await supabase
      .from("vendor_payouts")
      .update({
        status: "paid",
        paid_at: new Date().toISOString(),
        payment_reference: paymentReference.trim(),
        payment_proof_path: proofPath,
      })
      .eq("id", payoutId);

    if (error) {
      toast.error(error.message || "Failed to mark payout as credited");
      return false;
    }
    toast.success("Payout marked paid - the boutique has been emailed");
    await fetchPayouts();
    return true;
  };

  // Bank declined: the DB puts the orders back in the boutique's queue,
  // flags its bank details for update and notifies it.
  const markFailed = async (payoutId: string, reason: string) => {
    const { error } = await supabase
      .from("vendor_payouts")
      .update({ status: "failed", failure_reason: reason.trim() })
      .eq("id", payoutId);

    if (error) {
      toast.error(error.message || "Failed to mark payout as declined");
      return false;
    }
    toast.success("Payout marked declined - orders are back in the boutique's queue");
    await fetchPayouts();
    return true;
  };

  // RazorpayX: sends pending payouts (each order re-checked first - only
  // those whose return/exchange window has closed go).
  const [sending, setSending] = useState(false);
  const sendViaRazorpayX = async (payoutIds: string[] | "all") => {
    setSending(true);
    const { data, errorMessage } = await invokeEdgeFunction<{
      results: { payout_id: string; ok: boolean; amount?: number; status?: string; error?: string }[];
    }>("razorpayx-payouts", payoutIds === "all" ? { action: "send", all: true } : { action: "send", payout_ids: payoutIds });
    setSending(false);
    if (errorMessage) {
      toast.error(errorMessage);
      return;
    }
    const results = data?.results ?? [];
    const sent = results.filter((r) => r.ok && (r.amount ?? 0) > 0);
    const failed = results.filter((r) => !r.ok);
    if (sent.length) toast.success(`Sent ${sent.length} payout${sent.length > 1 ? "s" : ""} via RazorpayX`);
    if (failed.length) {
      toast.error(`${failed.length} payout${failed.length > 1 ? "s" : ""} not sent`, {
        description: [...new Set(failed.map((f) => f.error))].join(" • "),
        duration: 10000,
      });
    }
    if (!results.length) toast.info("No payouts waiting to be sent");
    await fetchPayouts();
  };

  return { payouts, loading, generating, generatePayouts, markPaid, markFailed, sending, sendViaRazorpayX, refetch: fetchPayouts };
}
