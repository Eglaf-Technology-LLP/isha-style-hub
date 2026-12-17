import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ImageOff, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { fetchProductWithVariants, variantImages, type Product } from "@/hooks/useProducts";
import { aiContentLabel } from "@/lib/aiContent";
import { readSetup } from "@/lib/customisation";
import { readSoldOutSetup, soldOutChargeLabel, soldOutTermsFor } from "@/lib/soldOutMadeToOrder";
import { formatDateTime } from "@/lib/dates";
import { formatINR } from "@/lib/format";
import { gstRateForInclusive, gstRateForValue, type GstRule } from "@/lib/gst";
import { describeGst } from "@/hooks/useHsnCodes";

// Columns the shared Product type leaves out but "*" brings back.
type ViewedProduct = Product & { low_stock_threshold?: number | null; tags?: string[] | null };

interface CategoryInfo {
  name: string;
  hsn_codes: ({ code: string } & GstRule) | null;
}

// The GST rate(s) this product is priced at. An apparel HSN has a price band
// (5% up to Rs 2,500, 18% above), so the rate comes from each piece's value,
// as in the product form - not the HSN's base rate.
function gstRatesFor(p: ViewedProduct, rule: GstRule): number[] {
  const rates = p.variants.length
    ? p.variants.map((v) => gstRateForValue(rule, Number(v.product_value) || 0))
    : [p.product_value != null ? gstRateForValue(rule, Number(p.product_value)) : gstRateForInclusive(rule, Number(p.price) || 0)];
  return [...new Set(rates)].sort((a, b) => a - b);
}

interface Props {
  productId: string | null;
  // Shown while the product loads, and when it has no vendor.
  vendorName?: string | null;
  onOpenChange: (open: boolean) => void;
}

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <div className="text-sm font-medium break-words">{value ?? "—"}</div>
    </div>
  );
}

const yesNo = (v: boolean | null | undefined) => (v ? "Yes" : "No");
const money = (v: number | null | undefined) => (v == null ? null : formatINR(Number(v)));

// Everything about one product, read only, for an admin reviewing it in
// Vendor product moderation (client, 7 Dec 2026). Nothing here saves.
export function ProductViewDialog({ productId, vendorName, onOpenChange }: Props) {
  const [product, setProduct] = useState<ViewedProduct | null>(null);
  const [category, setCategory] = useState<CategoryInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!productId) return;
    let cancelled = false;
    setProduct(null);
    setCategory(null);
    setError(null);
    setLoading(true);
    (async () => {
      try {
        const p = (await fetchProductWithVariants(productId)) as ViewedProduct;
        let cat: CategoryInfo | null = null;
        if (p.category_id) {
          const { data } = await supabase
            .from("categories")
            .select("name, hsn_codes(code, gst_rate, price_limit, gst_rate_above_limit)")
            .eq("id", p.category_id)
            .maybeSingle();
          cat = (data as unknown as CategoryInfo) ?? null;
        }
        if (cancelled) return;
        setProduct(p);
        setCategory(cat);
      } catch (e) {
        if (!cancelled) setError((e as { message?: string })?.message || "Couldn't load the product");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [productId]);

  const p = product;
  const soldOut = readSoldOutSetup(p);
  const soldOutTerms = p ? soldOutTermsFor(soldOut, Number(p.price) || 0) : null;
  const custom = readSetup(p);
  const hsn = category?.hsn_codes ?? null;
  const gstRates = p && hsn ? gstRatesFor(p, hsn) : [];
  const hasBand = !!hsn && hsn.price_limit != null && hsn.gst_rate_above_limit != null;
  const variantStock = p?.variants.reduce((sum, v) => sum + (Number(v.stock) || 0), 0) ?? 0;
  const dims = p && [p.length_cm, p.breadth_cm, p.height_cm].some((d) => d != null)
    ? `${p.length_cm ?? "?"} × ${p.breadth_cm ?? "?"} × ${p.height_cm ?? "?"} cm`
    : null;

  return (
    <Dialog open={!!productId} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle>{p?.name ?? "Product details"}</DialogTitle>
          <DialogDescription className="flex flex-wrap items-center gap-2">
            <span>{vendorName || "No vendor"}</span>
            {p && (
              <>
                <Badge variant="outline" className="capitalize">
                  {p.approval_status.replace(/_/g, " ")}
                </Badge>
                <Badge variant="outline">{p.is_active ? "Active" : "Inactive"}</Badge>
              </>
            )}
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="flex justify-center py-10">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          </div>
        ) : error ? (
          <p className="py-8 text-center text-sm text-destructive">{error}</p>
        ) : p ? (
          <ScrollArea className="max-h-[75vh] pr-3">
            <div className="space-y-6">
              {p.approval_status === "rejected" && p.rejection_reason && (
                <p className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
                  Rejected: {p.rejection_reason}
                </p>
              )}

              {/* Photos and video */}
              <section>
                <h4 className="mb-3 font-medium">Photos ({p.images.length})</h4>
                {p.images.length === 0 ? (
                  <div className="flex h-24 w-24 items-center justify-center rounded-md bg-muted">
                    <ImageOff className="h-6 w-6 text-muted-foreground" />
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                    {p.images.map((src, i) => (
                      <a key={`${src}-${i}`} href={src} target="_blank" rel="noreferrer" title="Open full size">
                        <img src={src} alt={`${p.name} photo ${i + 1}`} className="aspect-[3/4] w-full rounded-md border object-cover" />
                      </a>
                    ))}
                  </div>
                )}
                {p.video_url && (
                  <div className="mt-3 flex items-start gap-3">
                    <video src={p.video_url} controls muted playsInline className="h-40 w-28 rounded-md bg-black object-cover" />
                    <div className="space-y-1 text-xs text-muted-foreground">
                      <Badge variant="outline" className="text-[10px]">
                        Video {p.video_status ?? "pending"}
                      </Badge>
                      <p>
                        {(p.video_position ?? (p.video_is_primary ? 0 : null)) === 0
                          ? "Shown first"
                          : p.video_position != null
                            ? `Shown after photo ${p.video_position}`
                            : "Shown after the photos"}
                      </p>
                    </div>
                  </div>
                )}
              </section>

              <Separator />

              <section>
                <h4 className="mb-3 font-medium">Basics</h4>
                <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
                  <Field label="Category" value={category?.name ?? (p.category_id ? "—" : "None")} />
                  <Field
                    label="HSN / GST"
                    value={
                      hsn ? (
                        <>
                          {hsn.code} · {gstRates.map((r) => `${r}%`).join(" / ")}
                          {gstRates.length > 1 && " (by variant)"}
                          {hasBand && (
                            <span className="block text-xs font-normal text-muted-foreground">{describeGst(hsn)}</span>
                          )}
                        </>
                      ) : null
                    }
                  />
                  <Field label="SKU" value={p.sku ? <span className="font-mono">{p.sku}</span> : null} />
                  <Field label="AI declaration" value={aiContentLabel(p.ai_content_status)} />
                  <Field label="Added on" value={formatDateTime(p.created_at)} />
                  <Field label="Last updated" value={formatDateTime(p.updated_at)} />
                </div>
              </section>

              <Separator />

              <section>
                <h4 className="mb-3 font-medium">Price</h4>
                <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
                  <Field label="Product value (excl. GST)" value={money(p.product_value ?? p.price)} />
                  <Field label="Customer price (MRP incl. GST)" value={money(p.price)} />
                  {(p.compare_at_value != null || p.compare_at_price != null) && (
                    <Field
                      label="Before discount (value / MRP)"
                      value={`${money(p.compare_at_value) ?? "—"} / ${money(p.compare_at_price) ?? "—"}`}
                    />
                  )}
                </div>
              </section>

              <Separator />

              <section>
                <h4 className="mb-3 font-medium">Stock &amp; listing</h4>
                <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
                  <Field label="Listing" value={p.made_to_order ? "Made to Order" : "Ready to Ship"} />
                  <Field label="Ready to ship in" value={p.prep_days != null ? `${p.prep_days} days` : "Boutique default"} />
                  <Field label="Stock" value={p.variants.length ? `${variantStock} (all variants)` : p.stock_quantity} />
                  {!p.made_to_order && <Field label="Low-stock alert at" value={p.low_stock_threshold ?? null} />}
                  {!p.made_to_order && (
                    <Field
                      label="When a size sells out"
                      value={
                        soldOut.action === "hide"
                          ? "Hide that size"
                          : soldOut.action === "made_to_order"
                            ? soldOutTerms
                              ? `Make to order · ${soldOutChargeLabel(soldOutTerms)} · ${soldOutTerms.days} extra days`
                              : "Make to order"
                            : "Show it as sold out"
                      }
                    />
                  )}
                  <Field label="Returnable" value={yesNo(p.is_returnable)} />
                  <Field label="Cash on Delivery" value={yesNo(p.cod_available)} />
                  <Field
                    label="Customisation"
                    value={
                      custom.customisable
                        ? `Custom size · ${custom.customisation_pct}% charge${
                            custom.customisation_days != null ? ` · ${custom.customisation_days} extra days` : ""
                          }`
                        : "No"
                    }
                  />
                  {custom.customisation_options.length > 0 && (
                    <Field
                      label="Other customisations"
                      value={custom.customisation_options.map((o) => `${o.label} (${formatINR(o.price)})`).join(", ")}
                    />
                  )}
                </div>
              </section>

              {p.variants.length > 0 && (
                <>
                  <Separator />
                  <section>
                    <h4 className="mb-3 font-medium">Variants ({p.variants.length})</h4>
                    <div className="overflow-x-auto rounded-md border">
                      <table className="w-full text-sm">
                        <thead className="bg-muted/50 text-xs text-muted-foreground">
                          <tr>
                            <th className="p-2 text-left font-medium">Photo</th>
                            <th className="p-2 text-left font-medium">Variant</th>
                            <th className="p-2 text-left font-medium">SKU</th>
                            <th className="p-2 text-right font-medium">Value</th>
                            <th className="p-2 text-right font-medium">MRP</th>
                            <th className="p-2 text-right font-medium">Stock</th>
                          </tr>
                        </thead>
                        <tbody>
                          {p.variants.map((v) => {
                            const photo = variantImages(v)[0];
                            const options = Object.entries(v.options || {})
                              .map(([k, val]) => `${k}: ${val}`)
                              .join(" · ");
                            return (
                              <tr key={v.id} className="border-t">
                                <td className="p-2">
                                  {photo ? (
                                    <a href={photo} target="_blank" rel="noreferrer">
                                      <img src={photo} alt={v.name} className="h-12 w-10 rounded object-cover" />
                                    </a>
                                  ) : (
                                    <span className="text-xs text-muted-foreground">—</span>
                                  )}
                                </td>
                                <td className="p-2">
                                  <div className="font-medium">{v.name}</div>
                                  {options && <div className="text-xs text-muted-foreground">{options}</div>}
                                </td>
                                <td className="p-2 font-mono text-xs">{v.sku || "—"}</td>
                                <td className="p-2 text-right">{formatINR(v.product_value)}</td>
                                <td className="p-2 text-right">{formatINR(v.price)}</td>
                                <td className="p-2 text-right">{v.stock}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </section>
                </>
              )}

              <Separator />

              <section>
                <h4 className="mb-3 font-medium">Description</h4>
                {p.description?.trim() ? (
                  <p className="whitespace-pre-wrap text-sm">{p.description}</p>
                ) : (
                  <p className="text-sm text-muted-foreground">No description.</p>
                )}
              </section>

              {p.specifications.length > 0 && (
                <>
                  <Separator />
                  <section>
                    <h4 className="mb-3 font-medium">Specifications</h4>
                    <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
                      {p.specifications.map((s, i) => (
                        <Field key={`${s.label}-${i}`} label={s.label} value={s.value} />
                      ))}
                    </div>
                  </section>
                </>
              )}

              <Separator />

              <section>
                <h4 className="mb-3 font-medium">Product details &amp; parcel</h4>
                <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
                  <Field label="Country of origin" value={p.country_of_origin} />
                  <Field label="Net quantity" value={p.net_quantity} />
                  <Field label="Weight" value={p.weight_grams != null ? `${p.weight_grams} g` : null} />
                  <Field label="Parcel size (L × B × H)" value={dims} />
                  {!!p.tags?.length && <Field label="Tags" value={p.tags.join(", ")} />}
                </div>
              </section>
            </div>
          </ScrollArea>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
