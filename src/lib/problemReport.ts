import { useQuery } from '@tanstack/react-query';
import { useSession } from './auth';
import type { Order, OrderItem } from './orders';
import { supabase } from './supabase';

// Report a problem - the website's src/lib/problemReport.ts (235aa248,
// client 27 Nov 2026). Damage or a wrong item found after delivery is not a
// cancellation: for 24 hours from delivery the order shows "Report a
// problem" (unboxing video + photos compulsory, a reason and a note). The
// customer gets a ticket number by email; the admins and the boutique get a
// bell + email at once. After 24 hours the button hides, and no late case is
// taken.
//
// supabase/functions/report-order-problem checks the same numbers and keeps
// the same reason keys.

export const PROBLEM_REPORT_WINDOW_HOURS = 24;
export const PROBLEM_NOTE_MIN = 10;
export const PROBLEM_NOTE_MAX = 2000;
export const PROBLEM_MIN_PHOTOS = 1;
export const PROBLEM_MAX_PHOTOS = 6;
// Under the customer's own folder in the uploads bucket; the function takes
// evidence only from <user id>/problem-reports/.
export const PROBLEM_EVIDENCE_FOLDER = 'problem-reports';

export type ProblemReason =
  | 'damaged'
  | 'wrong_item'
  | 'missing_item'
  | 'measurement_off'
  | 'other';

export const PROBLEM_REASONS: { value: ProblemReason; label: string }[] = [
  { value: 'damaged', label: 'Damaged' },
  { value: 'wrong_item', label: 'Wrong item' },
  { value: 'missing_item', label: 'Missing item' },
  { value: 'measurement_off', label: 'Measurement more than 1 inch off' },
  { value: 'other', label: 'Other' },
];

export const problemReasonLabel = (reason: string) =>
  PROBLEM_REASONS.find(r => r.value === reason)?.label ?? reason;

// Client wording (27 Nov 2026): at checkout, in the "Delivered" email and
// bell, on the packing slip and on the order.
export const UNBOXING_RULE =
  'Please open your parcel within 24 hours of delivery and record an unboxing video – report any problem in My orders › Report a problem.';

// The moment a delivered part's Report a problem closes.
export function problemReportDeadline(
  deliveredAt: string | null | undefined,
): number | null {
  if (!deliveredAt) return null;
  return (
    new Date(deliveredAt).getTime() + PROBLEM_REPORT_WINDOW_HOURS * 3_600_000
  );
}

// The pieces whose part was delivered less than 24 hours ago (the function
// checks the same), and when the first of those closes.
export function problemWindowFor(
  order: Order,
  now = Date.now(),
): { items: OrderItem[]; closesAt: number | null } {
  const open = new Map<string, number>();
  for (const part of order.shipments) {
    const end =
      part.status === 'delivered'
        ? problemReportDeadline(part.delivered_at)
        : null;
    if (end !== null && end > now) open.set(part.id, end);
  }
  const items = order.items.filter(
    i => i.vendor_order_id && open.has(i.vendor_order_id),
  );
  return { items, closesAt: open.size ? Math.min(...open.values()) : null };
}

export interface ProblemReport {
  id: string;
  ticket: string;
  order_id: string;
  items: { order_item_id: string; product_title: string }[];
  reason: ProblemReason;
  status: 'open' | 'resolved';
  admin_note: string | null;
  resolved_at: string | null;
  created_at: string;
}

// This customer's reports on one order ("Customers view their own problem
// reports" policy).
export function useProblemReports(orderId: string | undefined) {
  const userId = useSession(st => st.user?.id ?? null);
  return useQuery({
    queryKey: ['problem-reports', orderId, userId],
    enabled: !!orderId && !!userId,
    queryFn: async (): Promise<ProblemReport[]> => {
      const { data, error } = await supabase
        .from('problem_reports')
        .select(
          'id, ticket, order_id, items, reason, status, admin_note, resolved_at, created_at',
        )
        .eq('order_id', orderId!)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as ProblemReport[];
    },
  });
}

export async function reportProblem(input: {
  orderId: string;
  itemIds: string[];
  reason: ProblemReason;
  note: string;
  videoUrl: string;
  photoUrls: string[];
}): Promise<{ ticket: string; ackSent: boolean } | { error: string }> {
  const { data, error } = await supabase.functions.invoke(
    'report-order-problem',
    {
      body: {
        order_id: input.orderId,
        order_item_ids: input.itemIds,
        reason: input.reason,
        note: input.note.trim(),
        video_url: input.videoUrl,
        photo_urls: input.photoUrls,
      },
    },
  );
  if (error) {
    // The function's own sentence ("A problem can be reported only within
    // 24 hours of delivery..."), else a plain one.
    let message =
      "Couldn't reach AllBoutiqs. Check your connection and try again.";
    try {
      const body = await (error as any).context?.json?.();
      if (body?.error) message = String(body.error);
    } catch {
      // no JSON body (network failure)
    }
    return { error: message };
  }
  if (!data?.ticket)
    return {
      error: data?.error
        ? String(data.error)
        : 'Something went wrong. Please try again.',
    };
  return { ticket: String(data.ticket), ackSent: data.ack_sent === true };
}
