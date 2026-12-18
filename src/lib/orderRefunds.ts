import { useQuery } from '@tanstack/react-query';
import type { Refund } from './orders';
import { supabase } from './supabase';

// Every refund on an order, wherever it went - the website's
// src/hooks/useOrderRefunds.ts (4b0e1ed, client 27 Nov 2026: a cancellation
// refunded to the AllBoutiqs Wallet showed "Refund processing" though the
// wallet had it). Two sources, both readable by the customer:
// - refunds: money back through the payment gateway - "processing" until the
//   gateway says processed.
// - order_cancellations: what a cancelled part was owed and where it went.
//   The wallet share is credited in the same step as the cancellation, so it
//   is refunded at once; with a gateway refund the rest of what was owed went
//   to the wallet.

export type RefundState = 'processing' | 'refunded' | 'failed';
export type RefundDestination = 'wallet' | 'original';

export interface RefundEntry {
  id: string;
  orderId: string;
  amount: number;
  // null: owed but not sent anywhere yet (the refund step failed).
  destination: RefundDestination | null;
  state: RefundState;
  at: string;
  reason: string | null;
  // The gateway refund behind it, when there is one this viewer can read.
  gateway: Refund | null;
}

interface CancellationRefund {
  id: string;
  order_id: string;
  vendor_order_id: string;
  refund_amount: number | null;
  refund_method: string | null;
  refund_id: string | null;
  refund_fee: number | null;
  refund_fee_gst: number | null;
  reason: string | null;
  created_at: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

const gatewayState = (status: string): RefundState =>
  status === 'processed'
    ? 'refunded'
    : status === 'failed'
    ? 'failed'
    : 'processing';

const gatewayEntry = (r: Refund): RefundEntry => ({
  id: r.id,
  orderId: r.order_id,
  amount: Number(r.amount),
  destination: 'original',
  state: gatewayState(r.status),
  at: r.initiated_at,
  reason: r.reason,
  gateway: r,
});

export function buildRefundEntries(
  refunds: Refund[],
  cancellations: CancellationRefund[],
): RefundEntry[] {
  const byId = new Map(refunds.map(r => [r.id, r]));
  const linked = new Set(
    cancellations.map(c => c.refund_id).filter((id): id is string => !!id),
  );
  const entries: RefundEntry[] = [];

  for (const c of cancellations) {
    const due = Number(c.refund_amount ?? 0);
    if (due <= 0) continue;
    const gw = c.refund_id ? byId.get(c.refund_id) : undefined;
    // Cancellations from before refund_method existed (2 Nov 2026) have none
    // but can still have a gateway refund: that one is shown below, as it is
    // (website bba75ba).
    if (c.refund_method === null && !c.refund_id) {
      entries.push({
        id: `cancel-${c.id}`,
        orderId: c.order_id,
        amount: due,
        destination: null,
        state: 'processing',
        at: c.created_at,
        reason: c.reason,
        gateway: null,
      });
      continue;
    }
    if (gw) entries.push(gatewayEntry(gw));
    else if (c.refund_id) {
      // A gateway refund this viewer can't read: still on its way.
      entries.push({
        id: c.refund_id,
        orderId: c.order_id,
        amount: due,
        destination: 'original',
        state: 'processing',
        at: c.created_at,
        reason: c.reason,
        gateway: null,
      });
      continue;
    }
    const toWallet = round2(
      due -
        (gw
          ? Number(gw.amount) +
            Number(c.refund_fee ?? 0) +
            Number(c.refund_fee_gst ?? 0)
          : 0),
    );
    if (toWallet > 0.009 && c.refund_method !== null) {
      entries.push({
        id: `wallet-${c.id}`,
        orderId: c.order_id,
        amount: toWallet,
        destination: 'wallet',
        state: 'refunded',
        at: c.created_at,
        reason: c.reason,
        gateway: null,
      });
    }
  }

  for (const r of refunds) if (!linked.has(r.id)) entries.push(gatewayEntry(r));
  return entries.sort((a, b) => b.at.localeCompare(a.at));
}

export interface RefundSummary {
  amount: number;
  state: RefundState;
  destinations: RefundDestination[];
}

// The order-level picture: still on its way if any part is; failed if one
// failed and none is on its way; otherwise refunded.
export function summariseRefunds(
  entries: RefundEntry[] | undefined,
): RefundSummary | null {
  if (!entries?.length) return null;
  const state: RefundState = entries.some(e => e.state === 'processing')
    ? 'processing'
    : entries.some(e => e.state === 'failed')
    ? 'failed'
    : 'refunded';
  const destinations = [
    ...new Set(
      entries
        .map(e => e.destination)
        .filter((d): d is RefundDestination => !!d),
    ),
  ];
  return {
    amount: round2(entries.reduce((s, e) => s + e.amount, 0)),
    state,
    destinations,
  };
}

// The same words and colours everywhere (website REFUND_STATE_STYLE).
export const REFUND_STATE_LABEL: Record<RefundState, string> = {
  processing: 'Refund processing',
  refunded: 'Refunded',
  failed: 'Refund failed',
};

// The customer's line under "Refund processing" (client, 8 Dec 2026; website
// ae9d194: a cancelled order showed the badge with nothing under it).
export const REFUND_PROCESSING_NOTE =
  'Refund within 5-7 working days after approval.';

// "to your AllBoutiqs Wallet" / "to your original payment method".
export function refundDestinationText(
  destinations: RefundDestination[],
): string {
  const wallet = 'your AllBoutiqs Wallet';
  const original = 'your original payment method';
  if (destinations.length === 2) return `to ${wallet} and ${original}`;
  if (destinations[0] === 'wallet') return `to ${wallet}`;
  if (destinations[0] === 'original') return `to ${original}`;
  return '';
}

// Refunds for one or more orders (one query per table), by order id. The
// key starts with 'refunds' and the order id, so cancelling refreshes it.
export function useOrderRefunds(orderIds: string[]) {
  const ids = [...new Set(orderIds)].sort();
  return useQuery({
    queryKey: ['refunds', ...ids],
    enabled: ids.length > 0,
    queryFn: async (): Promise<Map<string, RefundEntry[]>> => {
      const [refundsRes, cancelRes] = await Promise.all([
        supabase.from('refunds').select('*').in('order_id', ids),
        supabase
          .from('order_cancellations')
          .select(
            'id, order_id, vendor_order_id, refund_amount, refund_method, refund_id, refund_fee, refund_fee_gst, reason, created_at',
          )
          .in('order_id', ids),
      ]);
      const refunds = (refundsRes.data ?? []) as Refund[];
      const cancellations = (cancelRes.data ?? []) as CancellationRefund[];
      return new Map(
        ids.map(id => [
          id,
          buildRefundEntries(
            refunds.filter(r => r.order_id === id),
            cancellations.filter(c => c.order_id === id),
          ),
        ]),
      );
    },
  });
}
