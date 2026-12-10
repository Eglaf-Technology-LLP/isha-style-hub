import { parsePairs, stringifyPairs, parseBoolean, parseNumberOrNull } from "@/lib/excelImportExport";
import { ProductFormData, ProductVariant, ProductSpecification } from "@/hooks/useProducts";
import { uuid } from "@/lib/uuid";

// Deliberately narrower than useProducts.ts's own Product interface -
// this is exactly the set of fields import/export actually reads.
// VendorDashboard.tsx's own product list type (VendorProduct) has no
// vendor_id/created_at/updated_at/rejection_reason (the current vendor is
// already a given in that context) - keeping vendor_id optional here
// means both the admin Product type and the vendor's own product type
// satisfy this structurally, with no adapter/conversion needed at either
// call site.
export interface ImportExportProduct {
  id: string;
  name: string;
  description: string | null;
  category_id: string | null;
  vendor_id?: string | null;
  // Customer price (MRP incl. GST) and the boutique's Product Value (excl. GST).
  price: number;
  product_value?: number | null;
  sku: string | null;
  stock_quantity: number;
  is_active: boolean;
  images: string[];
  variants: ProductVariant[];
  weight_grams: number | null;
  length_cm: number | null;
  breadth_cm: number | null;
  height_cm: number | null;
  specifications: ProductSpecification[];
  country_of_origin: string;
  net_quantity: string;
  is_returnable: boolean;
  cod_available?: boolean;
}

// One row per variant/SKU (the Shopify/WooCommerce convention) - rows
// sharing the same "Product Handle" become one product's variant list.
// A product with no variants is still one row, with Variant Options blank
// and its SKU/Price/Stock read at the product level instead - mirrors the
// existing variant-less path already in insertProductRecord/applyProductUpdate.
export const PRODUCT_COLUMNS = {
  productId: "Product ID",
  handle: "Product Handle",
  name: "Product Name",
  description: "Description",
  category: "Category",
  // 3.1.2: the boutique is named by its code (AB0001), no vendor slug.
  boutiqueCode: "Boutique Code",
  countryOfOrigin: "Country of Origin",
  netQuantity: "Net Quantity",
  returnable: "Returnable (TRUE/FALSE)",
  codAvailable: "Cash on Delivery (TRUE/FALSE)",
  weightG: "Weight (g)",
  lengthCm: "Length (cm)",
  breadthCm: "Breadth (cm)",
  heightCm: "Height (cm)",
  specifications: "Specifications (label:value;label:value)",
  isActive: "Is Active (TRUE/FALSE)",
  variantOptions: "Variant Options (label:value;label:value)",
  sku: "SKU",
  // Product Value excl. GST (Part 7, 5.1); the customer price column is
  // export-only - the database adds GST on import.
  price: "Product Value (excl. GST)",
  customerPrice: "Customer Price (MRP incl. GST, read-only)",
  stock: "Stock",
  imageUrl: "Image URL",
} as const;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Files exported before 17 Nov 2026 name the boutique by its slug in this
// column; they still import.
const LEGACY_VENDOR_SLUG_COLUMN = "Vendor Slug";

export interface ProductImportGroup {
  handle: string;
  productId: string | null;
  formData: ProductFormData;
  variants: ProductVariant[];
  imageUrls: string[];
}

export interface ImportRowError {
  handle: string;
  rowNumber: number;
  message: string;
}

interface ParseContext {
  categoryIdByName: Map<string, string>;
  vendorIdByCode: Map<string, string>; // boutique code, lower case
  vendorIdBySlug: Map<string, string>; // old files only
  forcedVendorId?: string; // vendor-triggered import: always this vendor, column ignored
  // Mirrors the product form's own isTrusted ? "approved" : "pending_review"
  // rule exactly - only meaningful alongside forcedVendorId. Admin-triggered
  // imports leave approval_status unset, same as admin's own single-product
  // "Add Product" form does today (both fall through to the DB's own
  // pending_review default, an existing behavior this doesn't change).
  forcedVendorTrusted?: boolean;
}

function variantNameFromOptions(options: { label: string; value: string }[], fallbackSku: string): string {
  const values = options.map((o) => o.value).filter(Boolean);
  return values.length > 0 ? values.join(" / ") : fallbackSku || "Default";
}

// Validates and groups raw parsed rows into one entry per product. Every
// row in a group is checked before the group is considered valid - a bad
// row anywhere in a product's variant set fails that whole product, not
// just that one row, since a half-written product (some variants missing)
// would be worse than not importing it at all.
export function parseImportRows(
  rows: Record<string, string>[],
  ctx: ParseContext,
): { groups: ProductImportGroup[]; errors: ImportRowError[] } {
  const errors: ImportRowError[] = [];
  const byHandle = new Map<string, { row: Record<string, string>; rowNumber: number }[]>();

  // Files made before Product Value had a "Price" column holding the
  // customer price (GST included) - reading it as a Product Value would add
  // GST twice, so they're refused with what to do instead.
  if (rows.length > 0 && !(PRODUCT_COLUMNS.price in rows[0]) && "Price" in rows[0]) {
    return {
      groups: [],
      errors: [
        {
          handle: "(file)",
          rowNumber: 1,
          message:
            'This file has the old "Price" column. Prices are now entered as "Product Value (excl. GST)" - download a fresh export or template and fill in that column.',
        },
      ],
    };
  }

  // Neither the listing sheet (not recognised before this) nor a Table
  // export: one message for the file, not "Product Handle is required" on
  // every row.
  if (rows.length > 0 && !(PRODUCT_COLUMNS.handle in rows[0])) {
    return {
      groups: [],
      errors: [
        {
          handle: "(file)",
          rowNumber: 1,
          message:
            'This file is not recognised. To add products, upload the AllBoutiqs listing sheet (Excel or CSV) with its header row (Sr, Listing type, SKU, Category...) unchanged. To update products by SKU, upload a Table export - its row 1 has a "Product Handle" column.',
        },
      ],
    };
  }

  rows.forEach((row, i) => {
    const rowNumber = i + 2; // header is row 1
    const handle = row[PRODUCT_COLUMNS.handle]?.trim();
    if (!handle) {
      errors.push({ handle: "(missing)", rowNumber, message: "Product Handle is required" });
      return;
    }
    if (!byHandle.has(handle)) byHandle.set(handle, []);
    byHandle.get(handle)!.push({ row, rowNumber });
  });

  const groups: ProductImportGroup[] = [];

  for (const [handle, entries] of byHandle) {
    const first = entries[0].row;
    const name = first[PRODUCT_COLUMNS.name]?.trim();
    if (!name) {
      errors.push({ handle, rowNumber: entries[0].rowNumber, message: "Product Name is required" });
      continue;
    }

    const categoryName = first[PRODUCT_COLUMNS.category]?.trim();
    let categoryId: string | null = null;
    if (categoryName) {
      categoryId = ctx.categoryIdByName.get(categoryName.toLowerCase()) ?? null;
      if (!categoryId) {
        errors.push({ handle, rowNumber: entries[0].rowNumber, message: `Category "${categoryName}" not found` });
        continue;
      }
    }

    let vendorId: string | null | undefined = ctx.forcedVendorId;
    if (vendorId === undefined) {
      const code = first[PRODUCT_COLUMNS.boutiqueCode]?.trim();
      const legacySlug = first[LEGACY_VENDOR_SLUG_COLUMN]?.trim();
      if (code) {
        vendorId = ctx.vendorIdByCode.get(code.toLowerCase()) ?? null;
        if (!vendorId) {
          errors.push({ handle, rowNumber: entries[0].rowNumber, message: `No boutique has the code "${code}"` });
          continue;
        }
      } else if (legacySlug) {
        vendorId = ctx.vendorIdBySlug.get(legacySlug.toLowerCase()) ?? null;
        if (!vendorId) {
          errors.push({ handle, rowNumber: entries[0].rowNumber, message: `Boutique "${legacySlug}" not found` });
          continue;
        }
      } else {
        // Every product belongs to a boutique.
        errors.push({ handle, rowNumber: entries[0].rowNumber, message: "Boutique Code is required (e.g. AB0001)" });
        continue;
      }
    }

    const price = parseNumberOrNull(first[PRODUCT_COLUMNS.price]);
    const compareAtPrice = null; // not exposed in bulk template - edit individually if needed
    const weightGrams = parseNumberOrNull(first[PRODUCT_COLUMNS.weightG]);
    const lengthCm = parseNumberOrNull(first[PRODUCT_COLUMNS.lengthCm]);
    const breadthCm = parseNumberOrNull(first[PRODUCT_COLUMNS.breadthCm]);
    const heightCm = parseNumberOrNull(first[PRODUCT_COLUMNS.heightCm]);

    const hasAnyVariantOptions = entries.some((e) => e.row[PRODUCT_COLUMNS.variantOptions]?.trim());
    let rowFailed = false;
    let variants: ProductVariant[] = [];
    let productLevelSku = "";
    let productLevelStock = 0;

    if (entries.length === 1 && !hasAnyVariantOptions) {
      // Variant-less product - this single row's SKU/Price/Stock are the
      // product's own, matching insertProductRecord's existing
      // else-branch for products with no variants array.
      const stock = parseNumberOrNull(first[PRODUCT_COLUMNS.stock]);
      if (price === null || price <= 0) {
        errors.push({ handle, rowNumber: entries[0].rowNumber, message: "Product Value (excl. GST) must be a positive number" });
        continue;
      }
      productLevelSku = first[PRODUCT_COLUMNS.sku]?.trim() || "";
      productLevelStock = stock ?? 0;
    } else {
      for (const entry of entries) {
        const optionPairs = parsePairs(entry.row[PRODUCT_COLUMNS.variantOptions] ?? "");
        const variantPrice = parseNumberOrNull(entry.row[PRODUCT_COLUMNS.price]);
        const variantStock = parseNumberOrNull(entry.row[PRODUCT_COLUMNS.stock]);
        const sku = entry.row[PRODUCT_COLUMNS.sku]?.trim() || "";
        if (variantPrice === null || variantPrice <= 0) {
          errors.push({ handle, rowNumber: entry.rowNumber, message: "Product Value (excl. GST) must be a positive number" });
          rowFailed = true;
          continue;
        }
        const options: Record<string, string> = {};
        optionPairs.forEach((p) => (options[p.label] = p.value));
        variants.push({
          id: uuid(),
          name: variantNameFromOptions(optionPairs, sku),
          price: 0,
          product_value: variantPrice,
          sku: sku || undefined,
          stock: variantStock ?? 0,
          options,
          image_url: entry.row[PRODUCT_COLUMNS.imageUrl]?.trim() || null,
        });
      }
      if (rowFailed) continue;
      // A product with variants: its own SKU is the Product Handle (the
      // export writes the product's SKU there), unless that's its id.
      productLevelSku = UUID_RE.test(handle) ? "" : handle;
    }
    // 3.2.1: every product needs its SKU (the boutique's own code).
    if (!productLevelSku) {
      errors.push({
        handle,
        rowNumber: entries[0].rowNumber,
        message:
          entries.length === 1 && !hasAnyVariantOptions
            ? "SKU is required (the boutique's own code)"
            : "SKU is required - write the product's SKU as its Product Handle",
      });
      continue;
    }

    const specifications: ProductSpecification[] = parsePairs(first[PRODUCT_COLUMNS.specifications] ?? "");

    const formData: ProductFormData = {
      name,
      description: first[PRODUCT_COLUMNS.description]?.trim() || "",
      category_id: categoryId,
      product_value: price ?? (variants[0]?.product_value ?? 0),
      compare_at_value: compareAtPrice,
      sku: productLevelSku,
      stock_quantity: productLevelStock,
      is_active: parseBoolean(first[PRODUCT_COLUMNS.isActive], true),
      weight_grams: weightGrams,
      length_cm: lengthCm,
      breadth_cm: breadthCm,
      height_cm: heightCm,
      specifications,
      country_of_origin: first[PRODUCT_COLUMNS.countryOfOrigin]?.trim() || "India",
      net_quantity: first[PRODUCT_COLUMNS.netQuantity]?.trim() || "1 N",
      is_returnable: parseBoolean(first[PRODUCT_COLUMNS.returnable], true),
      // Only when the file has the column - an older export without it must
      // not switch COD back on for a product an admin turned it off for.
      ...(first[PRODUCT_COLUMNS.codAvailable]?.trim()
        ? { cod_available: parseBoolean(first[PRODUCT_COLUMNS.codAvailable], true) }
        : {}),
      vendor_id: vendorId,
      ...(ctx.forcedVendorId !== undefined
        ? { approval_status: ctx.forcedVendorTrusted ? "approved" : "pending_review" }
        : {}),
    };

    const imageUrl = first[PRODUCT_COLUMNS.imageUrl]?.trim();
    // Set explicitly so applyProductUpdate takes its "full replacement"
    // branch (productData.images !== undefined) rather than its "append
    // to what's already there" branch - re-importing the same file
    // repeatedly must not pile up duplicate images each time.
    formData.images = imageUrl ? [imageUrl] : [];

    groups.push({
      handle,
      productId: first[PRODUCT_COLUMNS.productId]?.trim() || null,
      formData,
      variants,
      imageUrls: imageUrl ? [imageUrl] : [],
    });
  }

  return { groups, errors };
}

// Flattens the catalog back into one row per variant for export - the
// exact inverse of parseImportRows, so re-importing an unmodified export
// round-trips to the same products (matched by Product ID) rather than
// creating duplicates.
export function productsToRows(
  products: ImportExportProduct[],
  opts: { includeVendorColumn: boolean; boutiqueCodeById?: Map<string, string>; categoryNameById: Map<string, string> },
): Record<string, string>[] {
  const rows: Record<string, string>[] = [];

  for (const product of products) {
    const categoryName = product.category_id ? opts.categoryNameById.get(product.category_id) ?? "" : "";
    const boutiqueCode =
      opts.includeVendorColumn && product.vendor_id ? opts.boutiqueCodeById?.get(product.vendor_id) ?? "" : "";
    const specifications = stringifyPairs(product.specifications ?? []);
    const handle = product.sku || product.id;

    const base: Record<string, string> = {
      [PRODUCT_COLUMNS.productId]: product.id,
      [PRODUCT_COLUMNS.handle]: handle,
      [PRODUCT_COLUMNS.name]: product.name,
      [PRODUCT_COLUMNS.description]: product.description ?? "",
      [PRODUCT_COLUMNS.category]: categoryName,
      ...(opts.includeVendorColumn ? { [PRODUCT_COLUMNS.boutiqueCode]: boutiqueCode } : {}),
      [PRODUCT_COLUMNS.countryOfOrigin]: product.country_of_origin,
      [PRODUCT_COLUMNS.netQuantity]: product.net_quantity,
      [PRODUCT_COLUMNS.returnable]: product.is_returnable ? "TRUE" : "FALSE",
      [PRODUCT_COLUMNS.codAvailable]: product.cod_available === false ? "FALSE" : "TRUE",
      [PRODUCT_COLUMNS.weightG]: product.weight_grams != null ? String(product.weight_grams) : "",
      [PRODUCT_COLUMNS.lengthCm]: product.length_cm != null ? String(product.length_cm) : "",
      [PRODUCT_COLUMNS.breadthCm]: product.breadth_cm != null ? String(product.breadth_cm) : "",
      [PRODUCT_COLUMNS.heightCm]: product.height_cm != null ? String(product.height_cm) : "",
      [PRODUCT_COLUMNS.specifications]: specifications,
      [PRODUCT_COLUMNS.isActive]: product.is_active ? "TRUE" : "FALSE",
    };

    if (product.variants.length === 0) {
      rows.push({
        ...base,
        [PRODUCT_COLUMNS.variantOptions]: "",
        [PRODUCT_COLUMNS.sku]: product.sku ?? "",
        [PRODUCT_COLUMNS.price]: String(product.product_value ?? product.price),
        [PRODUCT_COLUMNS.customerPrice]: String(product.price),
        [PRODUCT_COLUMNS.stock]: String(product.stock_quantity),
        [PRODUCT_COLUMNS.imageUrl]: product.images?.[0] ?? "",
      });
    } else {
      for (const variant of product.variants) {
        rows.push({
          ...base,
          [PRODUCT_COLUMNS.variantOptions]: stringifyPairs(
            Object.entries(variant.options ?? {}).map(([label, value]) => ({ label, value })),
          ),
          [PRODUCT_COLUMNS.sku]: variant.sku ?? "",
          [PRODUCT_COLUMNS.price]: String(variant.product_value ?? variant.price),
          [PRODUCT_COLUMNS.customerPrice]: String(variant.price),
          [PRODUCT_COLUMNS.stock]: String(variant.stock),
          [PRODUCT_COLUMNS.imageUrl]: variant.image_url ?? product.images?.[0] ?? "",
        });
      }
    }
  }

  return rows;
}

export function sampleProductTemplateRows(includeVendorColumn: boolean): Record<string, string>[] {
  const commonBase: Record<string, string> = {
    [PRODUCT_COLUMNS.description]: "Elegant hand-embroidered silk kurti",
    [PRODUCT_COLUMNS.category]: "Kurtis",
    [PRODUCT_COLUMNS.countryOfOrigin]: "India",
    [PRODUCT_COLUMNS.netQuantity]: "1 N",
    [PRODUCT_COLUMNS.returnable]: "TRUE",
    [PRODUCT_COLUMNS.codAvailable]: "TRUE",
    [PRODUCT_COLUMNS.weightG]: "300",
    [PRODUCT_COLUMNS.lengthCm]: "25",
    [PRODUCT_COLUMNS.breadthCm]: "20",
    [PRODUCT_COLUMNS.heightCm]: "5",
    [PRODUCT_COLUMNS.specifications]: "Fabric:Silk;Wash Care:Dry Clean Only;Fit:Regular",
    [PRODUCT_COLUMNS.isActive]: "TRUE",
    [PRODUCT_COLUMNS.imageUrl]: "https://example.com/product-image.jpg",
    ...(includeVendorColumn ? { [PRODUCT_COLUMNS.boutiqueCode]: "AB0001" } : {}),
  };

  return [
    {
      [PRODUCT_COLUMNS.productId]: "",
      [PRODUCT_COLUMNS.handle]: "SEK-MRN",
      [PRODUCT_COLUMNS.name]: "Silk Embroidered Kurti",
      ...commonBase,
      [PRODUCT_COLUMNS.variantOptions]: "Size:S;Color:Maroon",
      [PRODUCT_COLUMNS.sku]: "SEK-S-MRN",
      [PRODUCT_COLUMNS.price]: "1499",
      [PRODUCT_COLUMNS.customerPrice]: "",
      [PRODUCT_COLUMNS.stock]: "10",
    },
    {
      [PRODUCT_COLUMNS.productId]: "",
      [PRODUCT_COLUMNS.handle]: "SEK-MRN",
      [PRODUCT_COLUMNS.name]: "Silk Embroidered Kurti",
      ...commonBase,
      [PRODUCT_COLUMNS.variantOptions]: "Size:M;Color:Maroon",
      [PRODUCT_COLUMNS.sku]: "SEK-M-MRN",
      [PRODUCT_COLUMNS.price]: "1499",
      [PRODUCT_COLUMNS.customerPrice]: "",
      [PRODUCT_COLUMNS.stock]: "8",
    },
    {
      [PRODUCT_COLUMNS.productId]: "",
      [PRODUCT_COLUMNS.handle]: "CPD-001",
      [PRODUCT_COLUMNS.name]: "Cotton Printed Dupatta",
      [PRODUCT_COLUMNS.description]: "Lightweight block-printed cotton dupatta",
      [PRODUCT_COLUMNS.category]: "Western Wear",
      [PRODUCT_COLUMNS.countryOfOrigin]: "India",
      [PRODUCT_COLUMNS.netQuantity]: "1 N",
      [PRODUCT_COLUMNS.returnable]: "FALSE",
      [PRODUCT_COLUMNS.codAvailable]: "FALSE",
      [PRODUCT_COLUMNS.weightG]: "150",
      [PRODUCT_COLUMNS.lengthCm]: "20",
      [PRODUCT_COLUMNS.breadthCm]: "15",
      [PRODUCT_COLUMNS.heightCm]: "3",
      [PRODUCT_COLUMNS.specifications]: "Fabric:Cotton;Pattern:Block Print",
      [PRODUCT_COLUMNS.isActive]: "TRUE",
      [PRODUCT_COLUMNS.imageUrl]: "https://example.com/dupatta.jpg",
      ...(includeVendorColumn ? { [PRODUCT_COLUMNS.boutiqueCode]: "AB0001" } : {}),
      [PRODUCT_COLUMNS.variantOptions]: "",
      [PRODUCT_COLUMNS.sku]: "CPD-001",
      [PRODUCT_COLUMNS.price]: "599",
      [PRODUCT_COLUMNS.customerPrice]: "",
      [PRODUCT_COLUMNS.stock]: "25",
    },
  ];
}
