import { useQuery } from '@tanstack/react-query';
import { supabase } from './supabase';

// The day a made-to-order piece ships to the customer - the server's own
// estimate (shiprocket-estimate-delivery, no PIN code needed): the
// boutique's making days (working days) + the courier to our centre + our
// quality-check days, plus a chosen customisation's days (customised).
// The product page shows it as "Estimated N days" (client, 8 Dec 2026,
// website 9e78485: the days stay, with the word "Estimated"); checkout's
// line rules show "ships by <date>".
export function useShipsBy(
  vendorId: string | null | undefined,
  productId: string | null | undefined,
  {
    enabled,
    soldOutMadeToOrder = false,
    customised,
  }: { enabled: boolean; soldOutMadeToOrder?: boolean; customised?: boolean },
) {
  return useQuery({
    queryKey: ['ships-by', vendorId, productId, soldOutMadeToOrder, customised],
    enabled: enabled && !!vendorId && !!productId,
    staleTime: 10 * 60 * 1000,
    queryFn: async (): Promise<string | null> => {
      const { data } = await supabase.functions.invoke(
        'shiprocket-estimate-delivery',
        {
          body: {
            vendor_id: vendorId,
            items: [
              {
                product_id: productId,
                quantity: 1,
                ...(customised !== undefined ? { customised } : {}),
                ...(soldOutMadeToOrder ? { sold_out_made_to_order: true } : {}),
              },
            ],
          },
        },
      );
      return (data?.ships_by_date as string | null | undefined) ?? null;
    },
  });
}
