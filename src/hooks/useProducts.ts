import { useEffect } from "react";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { CustomisationOption } from "@/lib/customisation";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Json } from "@/integrations/supabase/types";
import type { AiContentStatus } from "@/lib/aiContent";
import { uploadShopMedia, type MediaFolder } from "@/lib/mediaStorage";

export interface ProductVariant {
  id: string;
  name: string;
  // The customer's price (MRP incl. GST) - worked out by the database.
  price: number;
  // What the boutique enters: Product Value excl. GST.
  product_value: number;
  sku?: string;
  stock: number;
  options: Record<string, string>;
  // The variant's first photo (kept for order lines, invoices, the
  // warehouse) - always images[0].
  image_url?: string | null;
  // All the variant's photos, in the order the boutique arranged them.
  images?: string[];
  // Saved variants only (a size just added in the editor has none yet).
  created_at?: string | null;
  updated_at?: string | null;
}

// A variant's photos in order - older rows only have image_url.
export const variantImages = (v: Pick<ProductVariant, "image_url" | "images"> | null | undefined): string[] =>
  v?.images?.length ? v.images : v?.image_url ? [v.image_url] : [];

// The photo columns to write for a variant.
const variantPhotoColumns = (v: ProductVariant) => {
  const images = variantImages(v).filter(Boolean);
  return { images, image_url: images[0] ?? null };
};

// adjust_stock's _variant_id/_reason/_reference_order_id are nullable uuid/text
// columns in Postgres, but supabase gen types always marks RPC args as
// required strings - the cast below is narrowly working around that codegen
// gap, not a real type-safety hole (Postgres accepts NULL for all three).
async function adjustStock(args: {
  productId: string;
  variantId: string | null;
  delta: number;
  movementType: "sale" | "restock" | "manual_adjustment" | "return" | "correction";
  reason: string | null;
  referenceOrderId?: string | null;
}) {
  const { error } = await supabase.rpc("adjust_stock", {
    _product_id: args.productId,
    _variant_id: args.variantId,
    _delta: args.delta,
    _movement_type: args.movementType,
    _reason: args.reason,
    _reference_order_id: args.referenceOrderId ?? null,
  } as any);
  if (error) throw error;
}

export interface ProductSpecification {
  label: string;
  value: string;
}

export interface Product {
  id: string;
  category_id: string | null;
  vendor_id: string | null;
  name: string;
  description: string | null;
  // Customer prices (MRP incl. GST), worked out by the database from the
  // boutique's Product Values (excl. GST) below.
  price: number;
  compare_at_price: number | null;
  product_value?: number | null;
  compare_at_value?: number | null;
  sku: string | null;
  stock_quantity: number;
  is_active: boolean;
  images: string[];
  variants: ProductVariant[];
  approval_status: string;
  rejection_reason: string | null;
  weight_grams: number | null;
  length_cm: number | null;
  breadth_cm: number | null;
  height_cm: number | null;
  specifications: ProductSpecification[];
  country_of_origin: string;
  net_quantity: string;
  // Return & Refund eligibility - there is no exchange (4 Dec 2026), so a
  // non-returnable product can't come back at all (customised pieces still
  // can if damaged / wrong). Snapshotted onto order_items at checkout so a later policy change here
  // never retroactively affects an order already placed.
  is_returnable: boolean;
  // Cash on Delivery allowed for this product (set by the boutique,
  // changeable by admins). Checkout offers COD only if every item allows it.
  cod_available: boolean;
  prep_days?: number | null;
  made_to_order?: boolean;
  // "When a size sells out" (Ready to Ship) - see src/lib/soldOutMadeToOrder.ts.
  sold_out_action?: string | null;
  sold_out_extra_amount?: number | null;
  sold_out_extra_pct?: number | null;
  sold_out_extra_days?: number | null;
  // Customisation (made to measure / extra options, each priced) - see
  // src/lib/customisation.ts.
  customisable?: boolean;
  customisation_options?: unknown;
  custom_size_price?: number | null;
  customisation_pct?: number | null;
  customisation_days?: number | null;
  ai_content_status: string | null;
  ai_original_photo_paths: string[];
  video_url: string | null;
  video_is_primary: boolean;
  // Photos shown before the video (0 = video first); null = after them all.
  video_position?: number | null;
  video_status: string | null;
  created_at: string;
  updated_at: string;
  // Optional/nullable - only populated by queries that join it in
  // (listing pages), not by every caller of this shared type (e.g. admin
  // forms). Null for a genuinely platform-direct product (vendor_id is
  // null); ProductCard falls back to the platform's own name in that case,
  // which is the semantically correct display, not just a safety net.
  vendor?: { name: string } | null;
}

export function mapDbVariant(v: {
  id: string;
  name: string;
  price: number | null;
  product_value?: number | null;
  sku: string | null;
  stock: number;
  options: unknown;
  image_url?: string | null;
  images?: string[] | null;
  created_at?: string | null;
  updated_at?: string | null;
}): ProductVariant {
  return {
    id: v.id,
    name: v.name,
    price: Number(v.price) || 0,
    product_value: Number(v.product_value ?? v.price) || 0,
    sku: v.sku || undefined,
    stock: v.stock,
    options: (v.options as Record<string, string>) || {},
    image_url: v.image_url ?? null,
    images: variantImages({ image_url: v.image_url ?? null, images: v.images ?? [] }),
    created_at: v.created_at ?? null,
    updated_at: v.updated_at ?? null,
  };
}

export interface ProductFormData {
  name: string;
  description: string;
  category_id: string | null;
  // Product Value excl. GST (and the pre-discount value, if any); the
  // database adds GST to make the customer's price.
  product_value: number;
  compare_at_value: number | null;
  sku: string;
  stock_quantity: number;
  // Low-stock alert for each size (src/hooks/useLowStockAlerts.ts); left out
  // = unchanged (a new product gets the database default, 1).
  low_stock_threshold?: number;
  is_active: boolean;
  // Optional parcel weight/dimensions used when booking a real courier
  // shipment - left unset, "Ship Now" falls back to a platform default.
  weight_grams?: number | null;
  length_cm?: number | null;
  breadth_cm?: number | null;
  height_cm?: number | null;
  // Free-form product details (Wash Care, Fabric, Package Contains...) -
  // varies product to product, not a fixed schema. Compliance-style
  // fields (Marketed By, Customer Care, Commodity) are computed from the
  // vendor/category at display time instead of stored per product.
  specifications?: ProductSpecification[];
  country_of_origin?: string;
  net_quantity?: string;
  is_returnable?: boolean;
  cod_available?: boolean;
  prep_days?: number | null;
  made_to_order?: boolean;
  // Sent together (all four) when the form has them.
  sold_out_action?: "made_to_order" | "hide" | null;
  sold_out_extra_amount?: number | null;
  sold_out_extra_pct?: number | null;
  sold_out_extra_days?: number | null;
  customisable?: boolean;
  customisation_options?: CustomisationOption[];
  custom_size_price?: number | null;
  customisation_pct?: number | null;
  customisation_days?: number | null;
  ai_content_status?: AiContentStatus | null;
  ai_original_photo_paths?: string[];
  video_url?: string | null;
  video_is_primary?: boolean;
  video_position?: number | null;
  // vendor_id is always set by the product form (ProductEditorForm, where
  // it's required) and the product import; approval_status only by the
  // vendor side and admin edits. Omitting either leaves it untouched.
  vendor_id?: string | null;
  approval_status?: string;
  // Full replacement image list in the arranged order, set by
  // ProductEditorForm - see applyProductUpdate.
  images?: string[];
}

export async function uploadProductImages(images: File[]): Promise<string[]> {
  const imageUrls: string[] = [];
  for (const image of images) {
    const url = await uploadImageFile(image, "products");
    if (url) imageUrls.push(url);
  }
  return imageUrls;
}

// Single-file upload (a photo or a product video), reused for variant
// images and anywhere else that needs one file rather than a batch. folder
// picks the path prefix - "products" for admin uploads, "vendor-uploads"
// for vendor uploads, since vendors may only write under that prefix (they
// can't write to "products" at all). "hero" holds the home page banner
// photos (Admin > Home Banner); like "products", only admins can write
// there. Goes to Cloudflare R2 once it is set up (lib/mediaStorage).
export type UploadFolder = MediaFolder;

export async function uploadImageFile(image: File, folder: UploadFolder): Promise<string | null> {
  return uploadShopMedia(image, folder);
}

export async function fetchProductWithVariants(id: string): Promise<Product> {
  const { data, error } = await supabase
    .from("products")
    .select("*, product_variants(*)")
    .eq("id", id)
    .single();
  if (error) throw error;

  return {
    ...data,
    images: (data.images as string[]) || [],
    variants: (data.product_variants || []).map(mapDbVariant),
    specifications: (data.specifications as unknown as ProductSpecification[]) || [],
  };
}

// Shared by useProducts()'s addProduct and VendorProductDialog, so there is
// exactly one place that creates a product + its variants - previously
// VendorProductDialog wrote directly to Supabase and never touched variants
// at all, which is how the two write paths drifted out of sync in the first
// place. Every unit of starting stock is routed through adjust_stock (rather
// than written directly) so it lands in stock_movements too - the audit
// trail is complete from creation, not just from the first edit.
export async function insertProductRecord(
  productData: ProductFormData,
  imageUrls: string[],
  variants: ProductVariant[] = []
): Promise<string> {
  const { data, error } = await supabase
    .from("products")
    .insert({
      name: productData.name,
      description: productData.description || null,
      category_id: productData.category_id || null,
      product_value: productData.product_value,
      compare_at_value: productData.compare_at_value || null,
      sku: productData.sku || null,
      stock_quantity: 0,
      is_active: productData.is_active,
      images: imageUrls,
      weight_grams: productData.weight_grams || null,
      length_cm: productData.length_cm || null,
      breadth_cm: productData.breadth_cm || null,
      height_cm: productData.height_cm || null,
      specifications: (productData.specifications ?? []) as unknown as Json,
      is_returnable: productData.is_returnable ?? true,
      cod_available: productData.cod_available ?? true,
      ...(productData.prep_days !== undefined ? { prep_days: productData.prep_days } : {}),
      ...(productData.low_stock_threshold !== undefined ? { low_stock_threshold: productData.low_stock_threshold } : {}),
      ...(productData.made_to_order !== undefined ? { made_to_order: productData.made_to_order } : {}),
      ...(productData.sold_out_action !== undefined
        ? {
            sold_out_action: productData.sold_out_action,
            sold_out_extra_amount: productData.sold_out_extra_amount ?? null,
            sold_out_extra_pct: productData.sold_out_extra_pct ?? null,
            sold_out_extra_days: productData.sold_out_extra_days ?? null,
          }
        : {}),
      ...(productData.customisable !== undefined
        ? {
            customisable: productData.customisable,
            customisation_options: (productData.customisation_options ?? []) as unknown as Json,
            custom_size_price: productData.custom_size_price ?? null,
            customisation_pct: productData.customisation_pct ?? null,
            customisation_days: productData.customisation_days ?? null,
          }
        : {}),
      ai_content_status: productData.ai_content_status ?? null,
      ai_original_photo_paths: productData.ai_original_photo_paths ?? [],
      video_url: productData.video_url ?? null,
      video_is_primary: productData.video_is_primary ?? false,
      ...(productData.video_position !== undefined ? { video_position: productData.video_position } : {}),
      ...(productData.country_of_origin ? { country_of_origin: productData.country_of_origin } : {}),
      ...(productData.net_quantity ? { net_quantity: productData.net_quantity } : {}),
      ...(productData.vendor_id !== undefined ? { vendor_id: productData.vendor_id } : {}),
      ...(productData.approval_status !== undefined
        ? { approval_status: productData.approval_status, rejection_reason: null }
        : {}),
    })
    .select()
    .single();

  if (error) throw error;

  if (variants.length > 0) {
    for (const variant of variants) {
      const { data: variantRow, error: variantError } = await supabase
        .from("product_variants")
        .insert({
          product_id: data.id,
          name: variant.name,
          sku: variant.sku || null,
          options: variant.options,
          product_value: variant.product_value,
          ...variantPhotoColumns(variant),
          stock: 0,
        })
        .select()
        .single();
      if (variantError) throw variantError;

      if (variant.stock > 0) {
        await adjustStock({
          productId: data.id,
          variantId: variantRow.id,
          delta: variant.stock,
          movementType: "restock",
          reason: "Initial stock on product creation",
        });
      }
    }
  } else if (productData.stock_quantity > 0) {
    await adjustStock({
      productId: data.id,
      variantId: null,
      delta: productData.stock_quantity,
      movementType: "restock",
      reason: "Initial stock on product creation",
    });
  }

  return data.id;
}

// Products an admin adds for a boutique skip the review queue. The insert
// trigger (set_product_approval_status) marks a non-trusted boutique's new
// product pending_review - that's meant for the boutique's own uploads.
export async function approveProduct(id: string): Promise<void> {
  const { error } = await supabase
    .from("products")
    .update({ approval_status: "approved", rejection_reason: null })
    .eq("id", id);
  if (error) throw error;
}

// Shared by useProducts()'s updateProduct and VendorProductDialog. Note
// stock_quantity is deliberately never written directly here - it's
// protected at the DB level (see protect_stock_columns in the inventory
// migration) and can only change through adjustStock, which keeps it in
// sync with the variant sum (or, for variant-less products, adjusts it
// directly).
export async function applyProductUpdate(
  id: string,
  productData: Partial<ProductFormData>,
  existingProduct: Pick<Product, "images" | "variants" | "stock_quantity"> | undefined,
  imageUrls: string[] | undefined,
  variants: ProductVariant[] | undefined
): Promise<void> {
  const updateData: Record<string, unknown> = {
    name: productData.name,
    description: productData.description,
    category_id: productData.category_id,
    product_value: productData.product_value,
    compare_at_value: productData.compare_at_value,
    sku: productData.sku,
    is_active: productData.is_active,
  };
  if (productData.weight_grams !== undefined) updateData.weight_grams = productData.weight_grams || null;
  if (productData.length_cm !== undefined) updateData.length_cm = productData.length_cm || null;
  if (productData.breadth_cm !== undefined) updateData.breadth_cm = productData.breadth_cm || null;
  if (productData.height_cm !== undefined) updateData.height_cm = productData.height_cm || null;
  if (productData.specifications !== undefined) updateData.specifications = productData.specifications as unknown as Json;
  if (productData.country_of_origin !== undefined) updateData.country_of_origin = productData.country_of_origin;
  if (productData.net_quantity !== undefined) updateData.net_quantity = productData.net_quantity;
  if (productData.is_returnable !== undefined) updateData.is_returnable = productData.is_returnable;
  if (productData.cod_available !== undefined) updateData.cod_available = productData.cod_available;
  if (productData.prep_days !== undefined) updateData.prep_days = productData.prep_days;
  if (productData.low_stock_threshold !== undefined) updateData.low_stock_threshold = productData.low_stock_threshold;
  if (productData.made_to_order !== undefined) updateData.made_to_order = productData.made_to_order;
  if (productData.sold_out_action !== undefined) {
    updateData.sold_out_action = productData.sold_out_action;
    updateData.sold_out_extra_amount = productData.sold_out_extra_amount ?? null;
    updateData.sold_out_extra_pct = productData.sold_out_extra_pct ?? null;
    updateData.sold_out_extra_days = productData.sold_out_extra_days ?? null;
  }
  if (productData.customisable !== undefined) {
    updateData.customisable = productData.customisable;
    updateData.customisation_options = (productData.customisation_options ?? []) as unknown as Json;
    updateData.custom_size_price = productData.custom_size_price ?? null;
    updateData.customisation_pct = productData.customisation_pct ?? null;
    updateData.customisation_days = productData.customisation_days ?? null;
  }
  if (productData.ai_content_status !== undefined) updateData.ai_content_status = productData.ai_content_status;
  if (productData.ai_original_photo_paths !== undefined) updateData.ai_original_photo_paths = productData.ai_original_photo_paths;
  if (productData.video_url !== undefined) updateData.video_url = productData.video_url;
  if (productData.video_is_primary !== undefined) updateData.video_is_primary = productData.video_is_primary;
  if (productData.video_position !== undefined) updateData.video_position = productData.video_position;

  if (productData.vendor_id !== undefined) {
    updateData.vendor_id = productData.vendor_id;
  }
  if (productData.approval_status !== undefined) {
    updateData.approval_status = productData.approval_status;
    updateData.rejection_reason = null;
  }
  if (productData.images !== undefined) {
    // Vendor form: the textarea holds the complete desired image list, so
    // this replaces it outright rather than appending.
    updateData.images = productData.images;
  } else if (imageUrls) {
    // Admin form: newly uploaded files are appended to what's already
    // there; existing images are removed separately via removeProductImage.
    updateData.images = [...(existingProduct?.images || []), ...imageUrls];
  }

  const { error } = await supabase.from("products").update(updateData).eq("id", id);
  if (error) throw error;

  if (variants !== undefined) {
    const existingVariants = existingProduct?.variants || [];
    const incomingIds = new Set(variants.map((v) => v.id));

    // Removed: zero out its stock through adjust_stock first (so the
    // removal itself leaves an audit trail and the product's aggregate
    // stays in sync), then delete the now-empty row.
    for (const existing of existingVariants) {
      if (incomingIds.has(existing.id)) continue;
      if (existing.stock !== 0) {
        await adjustStock({
          productId: id,
          variantId: existing.id,
          delta: -existing.stock,
          movementType: "correction",
          reason: "Variant removed",
        });
      }
      const { error: deleteError } = await supabase
        .from("product_variants")
        .delete()
        .eq("id", existing.id);
      if (deleteError) throw deleteError;
    }

    for (const incoming of variants) {
      const existing = existingVariants.find((v) => v.id === incoming.id);

      if (!existing) {
        // New variant (VariantManager assigns it a client-side id) -
        // insert at zero stock, then adjust_stock brings it up to the
        // real starting quantity so that quantity is audited too.
        const { data: variantRow, error: insertError } = await supabase
          .from("product_variants")
          .insert({
            product_id: id,
            name: incoming.name,
            sku: incoming.sku || null,
            options: incoming.options,
            product_value: incoming.product_value,
            ...variantPhotoColumns(incoming),
            stock: 0,
          })
          .select()
          .single();
        if (insertError) throw insertError;

        if (incoming.stock > 0) {
          await adjustStock({
            productId: id,
            variantId: variantRow.id,
            delta: incoming.stock,
            movementType: "restock",
            reason: "New variant added",
          });
        }
        continue;
      }

      const { error: fieldsError } = await supabase
        .from("product_variants")
        .update({
          name: incoming.name,
          sku: incoming.sku || null,
          options: incoming.options,
          product_value: incoming.product_value,
          ...variantPhotoColumns(incoming),
        })
        .eq("id", existing.id);
      if (fieldsError) throw fieldsError;

      if (incoming.stock !== existing.stock) {
        await adjustStock({
          productId: id,
          variantId: existing.id,
          delta: incoming.stock - existing.stock,
          movementType: "manual_adjustment",
          reason: "Product edit",
        });
      }
    }
  } else if (
    productData.stock_quantity !== undefined &&
    existingProduct &&
    existingProduct.variants.length === 0 &&
    productData.stock_quantity !== existingProduct.stock_quantity
  ) {
    // Variant-less product, stock_quantity edited directly.
    await adjustStock({
      productId: id,
      variantId: null,
      delta: productData.stock_quantity - existingProduct.stock_quantity,
      movementType: "manual_adjustment",
      reason: "Product edit",
    });
  }
}

// The admin's whole catalogue (Products tab, Excel import/export). It is
// downloaded once and shared, then kept for 10 minutes (an Excel import
// reloads it); edits change the copy in place, including saves on the
// product editor page. Before, the admin page downloaded it on every visit, even
// just to show two counts. During bulk listing that was 2 full downloads per
// product saved: ~960 a day on 27 Nov 2026, the biggest part of the egress.
export const ADMIN_PRODUCTS_KEY = ["admin-products"];
const ADMIN_PRODUCTS_STALE_MS = 10 * 60_000;

// Supabase's API sends at most 1,000 rows a request (the project's
// max_rows), so one plain select stopped the admin's product list at 1,000
// of 1,603 products and left whole boutiques out (client, 22 Dec 2026). This
// asks page after page, moving on by what each page brought, until a page
// comes back empty - so it still gets everything if that limit changes. The
// query needs a unique order (end it with id), or rows could slip between
// pages; a row seen twice (one added while paging) is kept once.
const PAGE_ROWS = 1000;

async function fetchEveryRow<T extends { id: string }>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const rows: T[] = [];
  const seen = new Set<string>();
  for (let from = 0; ; ) {
    const { data, error } = await page(from, from + PAGE_ROWS - 1);
    if (error) throw error;
    if (!data || data.length === 0) return rows;
    for (const row of data) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      rows.push(row);
    }
    from += data.length;
  }
}

async function fetchAdminProducts(): Promise<Product[]> {
  let data;
  try {
    data = await fetchEveryRow((from, to) =>
      supabase
        .from("products")
        .select("*, product_variants(*), vendor:vendors(name)")
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, to),
    );
  } catch (error) {
    console.error("Error fetching products:", error);
    throw error;
  }

  return data.map((p) => ({
    ...p,
    images: (p.images as string[]) || [],
    variants: (p.product_variants || []).map(mapDbVariant),
    specifications: (p.specifications as unknown as ProductSpecification[]) || [],
  }));
}

// After the product editor saves: swaps in just that product (one row)
// instead of downloading the whole catalogue again.
export async function refreshAdminProduct(queryClient: QueryClient, id: string) {
  queryClient.invalidateQueries({ queryKey: PRODUCT_COUNTS_KEY });
  queryClient.invalidateQueries({ queryKey: PRODUCT_PICK_LIST_KEY });
  if (!queryClient.getQueryData(ADMIN_PRODUCTS_KEY)) return;
  try {
    const fresh = await fetchProductWithVariants(id);
    queryClient.setQueryData<Product[]>(ADMIN_PRODUCTS_KEY, (prev) => {
      if (!prev) return prev;
      const known = prev.find((p) => p.id === id);
      // The editor's row has no vendor name; keep the one already held.
      if (known) return prev.map((p) => (p.id === id ? { ...fresh, vendor: known.vendor } : p));
      return [fresh, ...prev];
    });
  } catch (e) {
    console.error("Couldn't refresh the saved product:", e);
    queryClient.invalidateQueries({ queryKey: ADMIN_PRODUCTS_KEY });
  }
}

// The admin page's "Total Products" card and the review badge: two counts,
// not the whole catalogue.
const PRODUCT_COUNTS_KEY = ["product-counts"];

export function useProductCounts() {
  return useQuery({
    queryKey: PRODUCT_COUNTS_KEY,
    staleTime: 60_000,
    queryFn: async () => {
      const [all, pending] = await Promise.all([
        supabase.from("products").select("id", { count: "exact", head: true }),
        supabase.from("products").select("id", { count: "exact", head: true }).eq("approval_status", "pending_review"),
      ]);
      if (all.error) throw all.error;
      if (pending.error) throw pending.error;
      return { total: all.count ?? 0, pendingReview: pending.count ?? 0 };
    },
  });
}

// Name and MRP of every product, for pickers (flash sales).
const PRODUCT_PICK_LIST_KEY = ["product-pick-list"];

export function useProductPickList() {
  const { data = [] } = useQuery({
    queryKey: PRODUCT_PICK_LIST_KEY,
    staleTime: ADMIN_PRODUCTS_STALE_MS,
    // Every product, not the first 1,000 (see fetchEveryRow).
    queryFn: () =>
      fetchEveryRow((from, to) =>
        supabase
          .from("products")
          .select("id, name, price")
          .order("created_at", { ascending: false })
          .order("id")
          .range(from, to),
      ),
  });
  return data;
}

export function useProducts() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ADMIN_PRODUCTS_KEY,
    staleTime: ADMIN_PRODUCTS_STALE_MS,
    queryFn: fetchAdminProducts,
  });
  const products = query.data ?? [];
  const loading = query.isPending;
  const { error: fetchError, refetch } = query;

  useEffect(() => {
    if (fetchError) toast.error("Failed to fetch products");
  }, [fetchError]);

  // Changes the shared copy; nothing to change before it has loaded.
  const setProducts = (change: (prev: Product[]) => Product[]) =>
    queryClient.setQueryData<Product[]>(ADMIN_PRODUCTS_KEY, (prev) => (prev ? change(prev) : prev));

  const fetchProducts = async () => {
    await refetch();
  };

  const addProduct = async (
    productData: ProductFormData,
    images: File[],
    variants: ProductVariant[] = []
  ): Promise<Product | null> => {
    try {
      const imageUrls = await uploadProductImages(images);
      const newId = await insertProductRecord(productData, imageUrls, variants);
      if (productData.vendor_id) await approveProduct(newId);
      const newProduct = await fetchProductWithVariants(newId);

      setProducts((prev) => [newProduct, ...prev]);
      toast.success("Product added successfully");
      return newProduct;
    } catch (error: any) {
      console.error("Error adding product:", error);
      toast.error(error.message || "Failed to add product");
      return null;
    }
  };

  const updateProduct = async (
    id: string,
    productData: Partial<ProductFormData>,
    newImages?: File[],
    variants?: ProductVariant[]
  ): Promise<boolean> => {
    try {
      const imageUrls = newImages && newImages.length > 0 ? await uploadProductImages(newImages) : undefined;
      const existingProduct = products.find((p) => p.id === id);

      await applyProductUpdate(id, productData, existingProduct, imageUrls, variants);

      await fetchProducts();
      toast.success("Product updated successfully");
      return true;
    } catch (error: any) {
      console.error("Error updating product:", error);
      toast.error(error.message || "Failed to update product");
      return false;
    }
  };

  const deleteProduct = async (id: string): Promise<boolean> => {
    try {
      const { error } = await supabase
        .from("products")
        .delete()
        .eq("id", id);

      if (error) throw error;

      setProducts((prev) => prev.filter((p) => p.id !== id));
      queryClient.invalidateQueries({ queryKey: PRODUCT_COUNTS_KEY });
      toast.success("Product deleted successfully");
      return true;
    } catch (error: any) {
      console.error("Error deleting product:", error);
      toast.error(error.message || "Failed to delete product");
      return false;
    }
  };

  const toggleProductCod = async (id: string, codAvailable: boolean): Promise<boolean> => {
    const { error } = await supabase.from("products").update({ cod_available: codAvailable }).eq("id", id);
    if (error) {
      console.error("Error updating Cash on Delivery:", error);
      toast.error(error.message || "Failed to update Cash on Delivery");
      return false;
    }
    setProducts((prev) => prev.map((p) => (p.id === id ? { ...p, cod_available: codAvailable } : p)));
    toast.success(`Cash on Delivery ${codAvailable ? "allowed" : "turned off"} for this product`);
    return true;
  };

  const toggleProductStatus = async (id: string, isActive: boolean): Promise<boolean> => {
    try {
      const { error } = await supabase
        .from("products")
        .update({ is_active: isActive })
        .eq("id", id);

      if (error) throw error;

      setProducts((prev) =>
        prev.map((p) => (p.id === id ? { ...p, is_active: isActive } : p))
      );
      toast.success(`Product ${isActive ? "activated" : "deactivated"}`);
      return true;
    } catch (error: any) {
      console.error("Error toggling product status:", error);
      toast.error(error.message || "Failed to update product status");
      return false;
    }
  };

  const removeProductImage = async (productId: string, imageUrl: string): Promise<boolean> => {
    try {
      const product = products.find(p => p.id === productId);
      if (!product) return false;

      const updatedImages = product.images.filter(img => img !== imageUrl);

      const { error } = await supabase
        .from("products")
        .update({ images: updatedImages })
        .eq("id", productId);

      if (error) throw error;

      setProducts(prev =>
        prev.map(p => p.id === productId ? { ...p, images: updatedImages } : p)
      );
      toast.success("Image removed");
      return true;
    } catch (error: any) {
      console.error("Error removing image:", error);
      toast.error("Failed to remove image");
      return false;
    }
  };

  // After a bulk action (ProductBulkBar) has already saved the change.
  const applyBulkUpdate = (ids: string[], patch: Partial<Pick<Product, "is_active" | "cod_available">>) => {
    const changed = new Set(ids);
    setProducts((prev) => prev.map((p) => (changed.has(p.id) ? { ...p, ...patch } : p)));
  };
  const applyBulkDelete = (ids: string[]) => {
    const gone = new Set(ids);
    setProducts((prev) => prev.filter((p) => !gone.has(p.id)));
    queryClient.invalidateQueries({ queryKey: PRODUCT_COUNTS_KEY });
  };

  return {
    products,
    loading,
    addProduct,
    updateProduct,
    deleteProduct,
    toggleProductStatus,
    toggleProductCod,
    removeProductImage,
    applyBulkUpdate,
    applyBulkDelete,
    refetch: fetchProducts,
  };
}
