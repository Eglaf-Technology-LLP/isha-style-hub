import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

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
