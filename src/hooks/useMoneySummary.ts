import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { moneyFigures, type MoneyFigures, type MoneySummaryRaw } from "@/lib/moneySummary";

// Every admin money figure from one database read (admin_money_summary), so
// the Dashboard, Payments and Settlements cards always agree.
export function useMoneySummary(isAdmin: boolean) {
  const [raw, setRaw] = useState<MoneySummaryRaw | null>(null);
  const [figures, setFigures] = useState<MoneyFigures | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    const { data, error: rpcError } = await supabase.rpc("admin_money_summary");
    if (rpcError || !data) {
      console.error("Error fetching the money summary:", rpcError);
      setError(rpcError?.message ?? "No figures came back");
      setRaw(null);
      setFigures(null);
    } else {
      const summary = data as unknown as MoneySummaryRaw;
      setRaw(summary);
      setFigures(moneyFigures(summary));
      setError(null);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (isAdmin) refetch();
    else setLoading(false);
  }, [isAdmin, refetch]);

  return { raw, figures, loading, error, refetch };
}
