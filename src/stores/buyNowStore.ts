import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type { CartItem } from "@/stores/cartStore";

// "Buy Now" (Developer Corrections Part 8, 18): checkout with only this one
// item; whatever is already in the cart stays there for later. Kept for the
// browser tab, so a refresh on checkout still has it. One piece can be two
// lines: its pieces from stock and the made-to-order ones above the stock
// (lib/cartSplit.ts).
interface BuyNowStore {
  items: CartItem[];
  // A tab still holding the one-line version from before 2 Dec 2026.
  item?: CartItem | null;
  setItems: (items: CartItem[]) => void;
  clear: () => void;
}

export const useBuyNowStore = create<BuyNowStore>()(
  persist(
    (set) => ({
      items: [],
      setItems: (items) => set({ items, item: null }),
      clear: () => set({ items: [], item: null }),
    }),
    { name: "allboutiqs-buy-now", storage: createJSONStorage(() => sessionStorage) },
  ),
);
