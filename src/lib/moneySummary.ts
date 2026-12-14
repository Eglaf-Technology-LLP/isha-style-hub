// Admin money figures: what public.admin_money_summary() returns (worked out
// in the database, to the paisa) and the totals the cards show, each built
// from those figures so every card adds up and the money check balances.

export interface MoneySummaryRaw {
  card: {
    charged: number; charged_n: number;
    failed: number; failed_n: number;
    fee_kept: number; fee_kept_gst: number; fee_kept_n: number;
    fee_refunded: number; fee_refunded_gst: number; fee_refunded_n: number;
    fee_missing_n: number;
  };
  card_refunds: { done: number; done_n: number; open: number; open_n: number; failed: number; failed_n: number };
  wallet: {
    used: number; used_n: number; released: number;
    cancel_refund: number; cancel_refund_n: number;
    return_refund: number; return_refund_n: number;
    adjustment: number; adjustment_n: number;
    balance: number;
  };
  cod: {
    collected: number; collected_n: number;
    with_courier: number; with_courier_n: number;
    on_way: number; on_way_n: number;
    cancelled: number; cancelled_n: number;
  };
  bank_refunds: { done: number; done_n: number; open: number; open_n: number };
  refund_charge: { fee: number; gst: number; n: number };
  courier: { cost: number; cod_charge: number; n: number; by_type: { type: string; n: number; cost: number; cod_charge: number }[] };
  settlements: { amount: number; n: number; fees: number; tax: number };
  boutiques: {
    parts_n: number;
    sales: number; shipping_credit: number;
    // fee_gst: GST on commission, technology fee and courier & logistics.
    // gateway_fee: the payment processing fee before GST; gateway_fee_gst its GST.
    commission: number; tech_fee: number; logistics_fee: number; fee_gst: number; gateway_fee: number; gateway_fee_gst: number;
    courier_charge: number; cod_handling: number; tcs: number; tds: number;
    reversed: number; net: number; shipping_kept: number;
    not_delivered: number; not_delivered_n: number;
    delivered_unpaid: number; delivered_unpaid_n: number;
    owed: number; owed_n: number;
    route_paid: number; route_paid_n: number;
  };
  payouts: { paid: number; paid_n: number; in_transfer: number; in_transfer_n: number; transfer_fees: number; transfer_fees_gst: number };
  // cod_charge: the customer's Cash on Delivery charge before GST; cod_charge_gst its GST.
  customer: { cod_charge: number; cod_charge_gst: number; cod_charge_n: number };
  orders: { active_n: number; cancelled_n: number };
}

export const r2 = (n: number) => Math.round(n * 100) / 100;
const sum = (...values: number[]) => r2(values.reduce((s, v) => s + Number(v || 0), 0));

export const SHIPMENT_TYPE_LABEL: Record<string, string> = {
  to_warehouse: "Boutique to warehouse",
  warehouse_to_customer: "Warehouse to customer",
  return_to_warehouse: "Customer return to warehouse",
  warehouse_to_boutique: "Warehouse back to boutique",
};

export function moneyFigures(raw: MoneySummaryRaw) {
  const { card, card_refunds, wallet, cod, bank_refunds, refund_charge, courier, settlements, boutiques: b, payouts, customer } =
    raw;

  // Money in, by how the customer paid.
  const cardKept = sum(card.charged, -card_refunds.done);
  const walletUsed = sum(wallet.used, -wallet.released);
  const codToCollect = sum(cod.with_courier, cod.on_way);
  const totalPaid = sum(card.charged, walletUsed, cod.collected);

  // Refunds.
  const walletRefunded = sum(wallet.cancel_refund, wallet.return_refund);
  const totalRefunded = sum(card_refunds.done, walletRefunded, bank_refunds.done);

  // Charges AllBoutiqs paid.
  const razorpayFees = sum(card.fee_kept, card.fee_refunded);
  const courierTotal = sum(courier.cost, courier.cod_charge);
  const transferFees = sum(payouts.transfer_fees, payouts.transfer_fees_gst);
  const totalCharges = sum(razorpayFees, courierTotal, transferFees);

  // Razorpay to the bank.
  const expectedFromRazorpay = sum(card.charged, -card_refunds.done, -razorpayFees);
  const notYetSettled = sum(expectedFromRazorpay, -settlements.amount);

  // Boutiques.
  const boutiqueDeductions = sum(
    b.commission, b.tech_fee, b.logistics_fee, b.fee_gst, b.gateway_fee, b.gateway_fee_gst, b.courier_charge, b.cod_handling,
    b.tcs, b.tds, b.reversed,
  );
  const paidToBoutiques = sum(payouts.paid, b.route_paid);
  const stillToPay = sum(b.net, -paidToBoutiques, -payouts.in_transfer);

  // AllBoutiqs' own money: the processing fee and the COD charge before GST;
  // their GST is held for the government (client check, 14 Dec 2026).
  const feesFromBoutiques = sum(b.commission, b.tech_fee, b.logistics_fee, b.gateway_fee, b.courier_charge, b.cod_handling);
  const customerCharges = sum(b.shipping_kept, customer.cod_charge, refund_charge.fee);
  const taxesHeld = sum(b.fee_gst, b.gateway_fee_gst, customer.cod_charge_gst, refund_charge.gst, b.tcs, b.tds);
  const netEarning = sum(feesFromBoutiques, customerCharges, -totalCharges);

  // Net sales: what customers paid for what they kept - goods (cancelled
  // parts and returned pieces out), delivery and COD charges; Cash on
  // Delivery orders count before the cash arrives.
  const netSales = sum(b.sales, b.shipping_credit, b.shipping_kept, customer.cod_charge, customer.cod_charge_gst);

  // Money check: everything that came in (or is still to come) belongs to
  // someone - the boutiques, the customers (wallet, refunds on the way),
  // the government (taxes) or AllBoutiqs. Costs are paid out of AllBoutiqs'
  // share, so they aren't in either side.
  const moneyIn = sum(cardKept, cod.collected, -bank_refunds.done, codToCollect);
  const belongs = sum(b.net, wallet.balance, card_refunds.open, taxesHeld, feesFromBoutiques, customerCharges);
  const difference = sum(moneyIn, -belongs);

  return {
    cardKept, walletUsed, codToCollect, totalPaid,
    walletRefunded, totalRefunded,
    razorpayFees, courierTotal, transferFees, totalCharges,
    expectedFromRazorpay, notYetSettled,
    boutiqueDeductions, paidToBoutiques, stillToPay,
    feesFromBoutiques, customerCharges, taxesHeld, netEarning, netSales,
    moneyIn, belongs, difference,
  };
}

export type MoneyFigures = ReturnType<typeof moneyFigures>;
