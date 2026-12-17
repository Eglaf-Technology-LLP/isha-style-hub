import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

// Product Value (Developer Corrections Part 7, 5.1): boutiques enter their
// Product Value EXCLUDING GST; the customer's price (MRP) = Product Value +
// GST at the category's HSN rate. The database works the real price out
// (price_with_gst, migration 20261024130000) - this is the same sum, for
// showing it while someone types.

export interface GstRule {
  gst_rate: number;
  price_limit: number | null;
  gst_rate_above_limit: number | null;
}

export function gstRateForValue(rule: GstRule | null | undefined, value: number): number {
  if (!rule) return 0;
  if (rule.price_limit == null || value <= Number(rule.price_limit)) return Number(rule.gst_rate);
  return Number(rule.gst_rate_above_limit ?? rule.gst_rate);
}

// GST rate for one piece sold at a GST-inclusive price, as the database's
// gst_rate_for: the band is decided on the value before GST at the lower rate.
export function gstRateForInclusive(rule: GstRule | null | undefined, unitPrice: number): number {
  if (!rule) return 0;
  const rate = Number(rule.gst_rate);
  if (rule.price_limit == null || unitPrice / (1 + rate / 100) <= Number(rule.price_limit)) return rate;
  return Number(rule.gst_rate_above_limit ?? rate);
}

// The GST inside a GST-inclusive line total, split the way the tax invoice
// splits it (invoice_line_amounts): taxable = round(total / (1 + rate)), GST
// = the rest.
export function gstInsideLine(rule: GstRule | null | undefined, lineTotal: number, quantity: number): number {
  if (!Number.isFinite(lineTotal) || lineTotal <= 0) return 0;
  const rate = gstRateForInclusive(rule, lineTotal / Math.max(quantity, 1));
  const taxable = Math.round(Number(((lineTotal * 100) / (1 + rate / 100)).toFixed(4))) / 100;
  return Math.round((lineTotal - taxable) * 100) / 100;
}

export interface GstBreakdown {
  rate: number;
  gst: number;
  price: number;
}

// null for a missing / non-positive value.
export function gstBreakdown(rule: GstRule | null | undefined, value: number): GstBreakdown | null {
  if (!Number.isFinite(value) || value <= 0) return null;
  const rate = gstRateForValue(rule, value);
  // value x (100 + rate) is the price in paise; rounded like Postgres round(_, 2).
  const price = Math.round(Number((value * (100 + rate)).toFixed(4))) / 100;
  return { rate, gst: Math.round((price - value) * 100) / 100, price };
}

// The Product Value (excl. GST) for a boutique that gives its full price
// (the listing sheet's MRP, GST included): the value whose database price
// (price_with_gst) is this price - or, when the paise don't allow it
// (values step by 1.05 / 1.18 paise), the nearest one below it, never above
// the boutique's MRP. null when no value comes within ₹1: a price just above
// the GST band has no value of its own (5% / 18% at ₹2,500 before GST:
// ₹2,626 - ₹2,950).
export function valueForCustomerPrice(
  rule: GstRule | null | undefined,
  price: number,
): { value: number; price: number } | null {
  if (!Number.isFinite(price) || price <= 0) return null;
  const rate = gstRateForInclusive(rule, price);
  const guess = Math.round((price * 100) / (1 + rate / 100));
  let best: { value: number; price: number } | null = null;
  for (const paise of [guess, guess - 1, guess + 1, guess - 2]) {
    const value = paise / 100;
    const b = gstBreakdown(rule, value);
    if (!b) continue;
    if (Math.abs(b.price - price) < 0.005) return { value, price: b.price };
    if (b.price < price && price - b.price <= 1 && (!best || b.price > best.price)) best = { value, price: b.price };
  }
  return best;
}

// Each category's GST rule by name, read fresh (the listing sheet download
// writes them into the sheet, so its GST boxes match what the upload charges).
export async function loadCategoryGstByName(): Promise<{ name: string; rule: GstRule | null }[]> {
  const { data, error } = await supabase
    .from("categories")
    .select("name, hsn_codes(gst_rate, price_limit, gst_rate_above_limit)")
    .order("name");
  if (error) throw error;
  return ((data ?? []) as { name: string; hsn_codes: GstRule | null }[]).map((c) => ({ name: c.name, rule: c.hsn_codes ?? null }));
}

let cached: Promise<Map<string, GstRule | null>> | null = null;

// Each category's GST rule, outside React (the same cached lookup as
// useCategoryGstRules).
export const loadCategoryGstRules = () => loadRules();

function loadRules() {
  cached ??= Promise.resolve(
    supabase
      .from("categories")
      .select("id, hsn_codes(gst_rate, price_limit, gst_rate_above_limit)")
      .then(({ data }) => {
        const map = new Map<string, GstRule | null>();
        for (const c of (data ?? []) as { id: string; hsn_codes: GstRule | null }[]) map.set(c.id, c.hsn_codes ?? null);
        return map;
      }),
  );
  return cached;
}

// Each category's GST rule (null = no HSN code set for it yet).
export function useCategoryGstRules() {
  const [rules, setRules] = useState<Map<string, GstRule | null> | null>(null);
  useEffect(() => {
    let alive = true;
    loadRules().then((m) => alive && setRules(m));
    return () => {
      alive = false;
    };
  }, []);
  return {
    loading: rules === null,
    ruleFor: (categoryId: string | null | undefined): GstRule | null =>
      (categoryId && rules?.get(categoryId)) || null,
    hasRule: (categoryId: string | null | undefined) => !!(categoryId && rules?.get(categoryId)),
  };
}
