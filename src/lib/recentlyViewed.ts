import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { useSession } from './auth';
import { supabase } from './supabase';

// "Recently viewed" on Home (the website's RecentlyViewedProducts): the last
// 10 pieces opened on this phone, newest first. Only ids are kept; the
// name, price and photo come from the database when Home shows them
// (storefront_cards), so a piece no longer on sale simply drops out.
const MAX = 10;

interface RecentlyViewedState {
  ids: string[];
  add: (id: string) => void;
  clear: () => void;
}

export const useRecentlyViewed = create<RecentlyViewedState>()(
  persist(
    set => ({
      ids: [],
      add: id =>
        set(st =>
          st.ids[0] === id
            ? st
            : { ids: [id, ...st.ids.filter(x => x !== id)].slice(0, MAX) },
        ),
      clear: () => set({ ids: [] }),
    }),
    {
      name: 'allboutiqs-recently-viewed',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: st => ({ ids: st.ids }),
    },
  ),
);

// Signed in, the list is the account's (table recently_viewed), so it
// follows the customer to the website and other phones (website
// useRecentlyViewed); signed out, this phone's.
export function useRecentIds(): string[] {
  const userId = useSession(st => st.user?.id ?? null);
  const local = useRecentlyViewed(st => st.ids);
  const { data } = useQuery({
    queryKey: ['recently-viewed', userId],
    enabled: !!userId,
    staleTime: 60 * 1000,
    queryFn: async (): Promise<string[]> => {
      const { data: rows, error } = await (supabase as any)
        .from('recently_viewed')
        .select('product_id')
        .eq('user_id', userId)
        .order('viewed_at', { ascending: false })
        .limit(MAX);
      if (error) throw error;
      return ((rows ?? []) as { product_id: string }[]).map(r => r.product_id);
    },
  });
  return userId && data ? data : local;
}

export function useRecentActions() {
  const qc = useQueryClient();
  const userId = useSession(st => st.user?.id ?? null);
  const refresh = () =>
    qc.invalidateQueries({ queryKey: ['recently-viewed', userId] });
  const add = async (productId: string) => {
    useRecentlyViewed.getState().add(productId);
    if (!userId) return;
    const { error } = await (supabase as any).from('recently_viewed').upsert(
      {
        user_id: userId,
        product_id: productId,
        viewed_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,product_id' },
    );
    if (!error) refresh();
  };
  const clear = async () => {
    useRecentlyViewed.getState().clear();
    if (!userId) return;
    const { error } = await (supabase as any)
      .from('recently_viewed')
      .delete()
      .eq('user_id', userId);
    if (!error) refresh();
  };
  return { add, clear };
}
