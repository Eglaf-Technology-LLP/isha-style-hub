import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { RecordStamps } from "@/lib/recordDates";

// Created / Last updated for rows that come from an RPC without them (e.g.
// statement_lines, cod_tracking): looked up by id, 150 ids per request.
type StampedTable = "vendor_orders" | "orders" | "return_requests" | "vendor_payouts" | "shipments";

export function useRecordStamps(table: StampedTable, ids: string[]): Map<string, RecordStamps> {
  const [stamps, setStamps] = useState<Map<string, RecordStamps>>(new Map());
  const key = [...new Set(ids)].sort().join(",");

  useEffect(() => {
    const list = key ? key.split(",") : [];
    if (!list.length) {
      setStamps(new Map());
      return;
    }
    let alive = true;
    (async () => {
      const out = new Map<string, RecordStamps>();
      for (let i = 0; i < list.length; i += 150) {
        const { data } = await supabase
          .from(table)
          .select("id, created_at, updated_at")
          .in("id", list.slice(i, i + 150));
        ((data ?? []) as unknown as ({ id: string } & RecordStamps)[]).forEach((r) =>
          out.set(r.id, { created_at: r.created_at, updated_at: r.updated_at }),
        );
      }
      return out;
    })().then((m) => alive && setStamps(m));
    return () => {
      alive = false;
    };
  }, [table, key]);

  return stamps;
}
