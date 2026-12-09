import { useQuery } from "@tanstack/react-query";
import { invokeEdgeFunction } from "@/lib/invokeEdgeFunction";
import { todayIst } from "@/lib/payoutDates";

// The day a made-to-order piece ships to the customer - the server's own
// estimate (shiprocket-estimate-delivery, no PIN code needed): the boutique's
// making days (working days) + the courier to our centre + our quality-check
// days, plus the customisation's days when one is chosen. The product page
// shows it as "Estimated N days" (client, 8 Dec 2026: the days stay, with the
// word "Estimated"); the Delivery date box itself shows only "Delivery by".
export function useShipsBy(
  vendorId: string | null | undefined,
  productId: string | null | undefined,
  {
    enabled,
    soldOutMadeToOrder = false,
    customised = false,
  }: { enabled: boolean; soldOutMadeToOrder?: boolean; customised?: boolean },
) {
  return useQuery({
    queryKey: ["ships-by", vendorId, productId, soldOutMadeToOrder, customised],
    enabled: enabled && !!vendorId && !!productId,
    staleTime: 10 * 60 * 1000,
    queryFn: async (): Promise<string | null> => {
      const { data } = await invokeEdgeFunction<{ ships_by_date?: string | null }>("shiprocket-estimate-delivery", {
        vendor_id: vendorId,
        items: [
          {
            product_id: productId,
            quantity: 1,
            ...(customised ? { customised: true } : {}),
            ...(soldOutMadeToOrder ? { sold_out_made_to_order: true } : {}),
          },
        ],
      });
      return data?.ships_by_date ?? null;
    },
  });
}

// Calendar days from today (India) to a "2027-01-04" date.
export function daysUntil(day: string): number {
  const [y, m, d] = day.split("-").map(Number);
  const [ty, tm, td] = todayIst().split("-").map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ty, tm - 1, td)) / 86_400_000);
}
