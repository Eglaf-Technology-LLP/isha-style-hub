import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toStoreProducts, type StoreProduct } from "@/hooks/useStorefront";
import { ProductCard } from "@/components/ProductCard";
import { Rail } from "@/components/storefront/Rail";
import { SectionHeading } from "@/components/storefront/SectionHeading";

interface CompleteTheLookProps {
  productId: string;
}

// AI stylist picks that go with this piece. Shown only once there are picks.
export function CompleteTheLook({ productId }: CompleteTheLookProps) {
  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [note, setNote] = useState<string>("");

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setProducts([]);
      setNote("");
      try {
        const { data, error } = await supabase.functions.invoke(
          "complete-the-look",
          { body: { productId } },
        );
        if (error) throw error;
        const ids: string[] = data?.productIds || [];
        if (cancelled || ids.length === 0) return;
        // Cards in the AI's order (storefront_cards keeps it).
        const { data: cards } = await supabase.rpc("storefront_cards", { p_ids: ids });
        const typed = toStoreProducts(cards);

        if (!cancelled) {
          setProducts(typed);
          setNote(data?.stylistNote || "");
        }
      } catch (e) {
        console.error("CompleteTheLook failed", e);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [productId]);

  if (products.length === 0) return null;

  return (
    <section className="border-t border-border bg-ivory py-14 md:py-20">
      <div className="store-container">
        <Rail
          header={
            <SectionHeading
              eyebrow="Styled by our AI stylist"
              title="Complete"
              accent="the look"
              subtitle={note ? `“${note}”` : undefined}
              className="mb-0 md:mb-0"
            />
          }
        >
          {products.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </Rail>
      </div>
    </section>
  );
}
