import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { buildWorkbook } from "@/lib/excelImportExport";
import { format } from "date-fns";
import { formatDate } from "@/lib/dates";
import { countsForPayout } from "@/lib/vendorMoney";

export interface VendorOrderEarning {
  id: string;
  orderId: string;
  createdAt: string;
  updatedAt: string;
  deliveredAt: string | null;
  status: string;
  // What the customer paid for this boutique's pieces (incl. GST), plus
  // the delivery charge when it goes to the boutique.
  grossSales: number;
  commissionRate: number;
  commissionAmount: number;
  // Payment Processing Service Fee %, before GST (0 on Cash on Delivery).
  processingFeeRate: number;
  // How the customer paid online (Razorpay: upi, card, emi...), if known.
  paidVia: string | null;
  // Everything else net_payable takes off (see compute_vendor_order_fees):
  // technology fee, GST on the platform fees, the Payment Processing Service
  // Fee and its GST, courier / COD handling (when charged to the boutique),
  // GST TCS and income-tax TDS.
  fees: FeeBreakdown;
  feesTotal: number;
  netPayable: number;
}

export interface FeeBreakdown {
  techFee: number;
  // GST on the commission, technology fee and courier & logistics charge.
  feeGst: number;
  // Payment Processing Service Fee: 2% of what the customer paid online, 3%
  // on EMI, before GST (parts priced before 14 Dec 2026: 2.36%, GST inside).
  processingFee: number;
  // 18% GST on the processing fee (with feeGst = the part's fee_gst_amount).
  processingGst: number;
  courierAndCod: number;
  tcs: number;
  tds: number;
}

export interface VendorEarningsSummary {
  grossSales: number;
  commissionDeducted: number;
  fees: FeeBreakdown;
  feesTotal: number;
  // Gross Sales - Commission - Fees & taxes, to the paisa.
  netPayable: number;
  orders: VendorOrderEarning[];
}

const r2 = (v: number) => Math.round(v * 100) / 100;
export const ZERO_FEES: FeeBreakdown = {
  techFee: 0,
  feeGst: 0,
  processingFee: 0,
  processingGst: 0,
  courierAndCod: 0,
  tcs: 0,
  tds: 0,
};
export const sumFees = (f: FeeBreakdown) =>
  r2(f.techFee + f.feeGst + f.processingFee + f.processingGst + f.courierAndCod + f.tcs + f.tds);
export const addFees = (a: FeeBreakdown, b: FeeBreakdown): FeeBreakdown => ({
  techFee: r2(a.techFee + b.techFee),
  feeGst: r2(a.feeGst + b.feeGst),
  processingFee: r2(a.processingFee + b.processingFee),
  processingGst: r2(a.processingGst + b.processingGst),
  courierAndCod: r2(a.courierAndCod + b.courierAndCod),
  tcs: r2(a.tcs + b.tcs),
  tds: r2(a.tds + b.tds),
});

// A nested embed via a single FK column can come back as an object or a
// one-element array depending on the client/typegen combo - same defensive
// unwrap already used in usePlatformRevenue.ts / useVendorPerformance.ts.
const unwrapOne = <T,>(value: T | T[] | null | undefined): T | null =>
  Array.isArray(value) ? (value[0] ?? null) : (value ?? null);

// The vendor_orders columns an earning is worked out from.
export const VENDOR_EARNING_COLUMNS =
  "id, order_id, created_at, updated_at, delivered_at, status, subtotal, shipping_cost, goods_value, shipping_to_boutique, commission_rate, commission_amount, tech_fee_amount, fee_gst_amount, gateway_fee_rate, gateway_fee_amount, gateway_fee_gst_amount, courier_charge, logistics_fee_amount, cod_handling_charge, tcs_amount, tds_amount, net_payable, rzp_reversed_amount, logistics_kept, order:orders(payment_status, payment_method, paid_via, cod_charge)";

// One boutique order's sale, commission, fees and net - the same stored
// figures net_payable is made of, so Gross - Commission - Fees always equals
// Net Payable (Developer Corrections Part 8, 6).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function toVendorOrderEarning(vo: any): VendorOrderEarning {
  const n = (v: unknown) => Number(v ?? 0);
  const toBoutique = !!vo.shipping_to_boutique;
  const processingGst = n(vo.gateway_fee_gst_amount);
  const fees: FeeBreakdown = {
    techFee: n(vo.tech_fee_amount),
    feeGst: r2(n(vo.fee_gst_amount) - processingGst),
    processingFee: n(vo.gateway_fee_amount),
    processingGst,
    // The courier & logistics charge per piece (its GST is in feeGst); a COD
    // charge the customer paid at checkout isn't the boutique's (Extra list M).
    courierAndCod: r2(
      n(vo.logistics_fee_amount) +
        (toBoutique ? n(vo.courier_charge) : 0) +
        (n(unwrapOne(vo.order)?.cod_charge) > 0 ? 0 : n(vo.cod_handling_charge)),
    ),
    tcs: n(vo.tcs_amount),
    tds: n(vo.tds_amount),
  };
  return {
    id: vo.id,
    orderId: vo.order_id,
    createdAt: vo.created_at,
    updatedAt: vo.updated_at ?? vo.created_at,
    deliveredAt: vo.delivered_at ?? null,
    status: vo.status,
    grossSales: r2((vo.goods_value != null ? n(vo.goods_value) : n(vo.subtotal)) + (toBoutique ? n(vo.shipping_cost) : 0)),
    commissionRate: n(vo.commission_rate),
    commissionAmount: n(vo.commission_amount),
    processingFeeRate: n(vo.gateway_fee_rate),
    paidVia: unwrapOne(vo.order)?.paid_via ?? null,
    fees,
    feesTotal: sumFees(fees),
    // What the boutique is actually paid (less anything Razorpay took back).
    netPayable: r2(n(vo.net_payable) - n(vo.rzp_reversed_amount)),
  };
}

// The commission/net_payable breakdown a vendor is entitled to see was
// already RLS-permitted on their own vendor_orders rows - this hook is the
// first thing to actually surface it, rather than only the commission
// *rate* they already saw on their dashboard stat card.
export function useVendorEarnings(vendorId: string | undefined) {
  const [summary, setSummary] = useState<VendorEarningsSummary | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (vendorId) {
      fetchEarnings();
    } else {
      setLoading(false);
    }
  }, [vendorId]);

  const fetchEarnings = async () => {
    if (!vendorId) return;
    setLoading(true);
    try {
      const { data: vendorOrders, error } = await supabase
        .from("vendor_orders")
        .select(VENDOR_EARNING_COLUMNS)
        .eq("vendor_id", vendorId)
        .order("created_at", { ascending: false });
      if (error) throw error;

      const eligible = (vendorOrders || []).filter((vo) => countsForPayout(vo, unwrapOne(vo.order)));

      const orders: VendorOrderEarning[] = eligible.map(toVendorOrderEarning);

      const fees = orders.reduce<FeeBreakdown>((t, o) => addFees(t, o.fees), ZERO_FEES);
      setSummary({
        grossSales: r2(orders.reduce((s, o) => s + o.grossSales, 0)),
        commissionDeducted: r2(orders.reduce((s, o) => s + o.commissionAmount, 0)),
        fees,
        feesTotal: sumFees(fees),
        netPayable: r2(orders.reduce((s, o) => s + o.netPayable, 0)),
        orders,
      });
    } catch (error) {
      console.error("Error fetching vendor earnings:", error);
    } finally {
      setLoading(false);
    }
  };

  // Per-order transaction detail, for the vendor's own accounting - not
  // just the period totals the summary cards show. One row per vendor_order
  // (the actual grain commission/net_payable exist at) rather than a fake
  // per-product split of a figure that's never computed per line item.
  const exportStatement = async () => {
    if (!summary || summary.orders.length === 0) return;

    const vendorOrderIds = summary.orders.map((o) => o.id);
    const { data: items } = await supabase
      .from("order_items")
      .select("vendor_order_id, product_title")
      .in("vendor_order_id", vendorOrderIds);

    const productsByVendorOrder = new Map<string, string[]>();
    (items ?? []).forEach((item) => {
      if (!item.vendor_order_id) return;
      const list = productsByVendorOrder.get(item.vendor_order_id) ?? [];
      list.push(item.product_title);
      productsByVendorOrder.set(item.vendor_order_id, list);
    });

    const rows = summary.orders.map((o) => ({
      "Order Date": formatDate(o.createdAt),
      "Order ID": o.orderId,
      Products: (productsByVendorOrder.get(o.id) ?? []).join(", "),
      "Gross Sales": o.grossSales,
      "Commission Rate %": o.commissionRate,
      Commission: o.commissionAmount,
      "Technology fee": o.fees.techFee,
      "GST on platform fees": o.fees.feeGst,
      "Payment processing fee %": o.processingFeeRate,
      "Payment processing fee": o.fees.processingFee,
      "GST on payment processing fee": o.fees.processingGst,
      "Courier & COD": o.fees.courierAndCod,
      "GST TCS": o.fees.tcs,
      "Income-tax TDS": o.fees.tds,
      "Fees & taxes": o.feesTotal,
      "Net Payable": o.netPayable,
    }));

    await buildWorkbook(rows, `earnings-statement-${format(new Date(), "yyyy-MM-dd")}.xlsx`);
  };

  return { summary, loading, refetch: fetchEarnings, exportStatement };
}
