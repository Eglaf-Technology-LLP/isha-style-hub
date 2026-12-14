import { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { AppError, errorMessage, serviceClient, getCallerUserId, isAdmin, isVendorMember, corsHeaders, jsonResponse } from "./auth.ts";
import { money } from "./money.ts";
import { notifyAllAdmins } from "./notify.ts";

const BASE_URL = "https://apiv2.shiprocket.in/v1/external";

// Re-exported so every existing `from "../_shared/shiprocket.ts"` import in
// the shiprocket-* functions keeps working unchanged - these now live in
// ./auth.ts since they're generic (used by create-razorpay-refund too).
export { errorMessage, serviceClient, getCallerUserId, isAdmin, isVendorMember, corsHeaders, jsonResponse };

export class ShiprocketError extends AppError {}

// Boutiques never see Shiprocket's name, its charges or its wallet (client,
// 27 Nov 2026): to them it is "the courier". A booking error that has its own
// boutique wording carries it here; admins still get the full message.
export class CourierError extends Error {
  boutiqueMessage: string;
  constructor(message: string, boutiqueMessage: string) {
    super(message);
    this.boutiqueMessage = boutiqueMessage;
  }
}

const NOT_FOR_BOUTIQUES = /shiprocket|wallet|recharge|balance|freight|coverage/i;
const BOUTIQUE_FALLBACK =
  "The courier service couldn't do this right now. Please try again in a few minutes, and contact AllBoutiqs if it keeps happening.";

// The error text for whoever pressed the button: the full one for an admin,
// the courier wording for a boutique. Anything from Shiprocket's own answer
// that names it, its wallet or its charges becomes the general message.
export function courierErrorFor(e: unknown, admin: boolean): string {
  const message = errorMessage(e);
  if (admin) return message;
  if (e instanceof CourierError) return e.boutiqueMessage;
  return NOT_FOR_BOUTIQUES.test(message) ? BOUTIQUE_FALLBACK : message;
}

// Shiprocket's own reason, only when a boutique may read it.
function boutiqueSafe(reason: string): string {
  return reason && !NOT_FOR_BOUTIQUES.test(reason) ? reason : "";
}

// Shiprocket's own bearer token is valid ~240 hours (10 days). Cached in
// a single-row, service-role-only table so we don't re-authenticate on
// every function call - re-logging in per call risks the same kind of
// send/auth rate limit already hit once this project with Supabase's own
// signup endpoint.
export async function getValidToken(supabase: SupabaseClient): Promise<string> {
  const { data: cached } = await supabase
    .from("shiprocket_tokens")
    .select("token, expires_at")
    .eq("id", 1)
    .maybeSingle();

  const oneDayMs = 24 * 60 * 60 * 1000;
  if (cached && new Date(cached.expires_at).getTime() - Date.now() > oneDayMs) {
    return cached.token;
  }

  const email = Deno.env.get("SHIPROCKET_EMAIL");
  const password = Deno.env.get("SHIPROCKET_PASSWORD");
  if (!email || !password) {
    throw new Error("SHIPROCKET_EMAIL/SHIPROCKET_PASSWORD not configured");
  }

  const res = await fetch(`${BASE_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const body = await res.json();
  if (!res.ok || !body.token) {
    console.error("Shiprocket auth failed", res.status, body);
    throw new ShiprocketError(res.status, "Shiprocket authentication failed", body);
  }

  const expiresAt = new Date(Date.now() + 239 * 60 * 60 * 1000).toISOString(); // 239h, 1h safety margin under their 240h
  await supabase
    .from("shiprocket_tokens")
    .upsert({ id: 1, token: body.token, expires_at: expiresAt, updated_at: new Date().toISOString() });

  return body.token;
}

// Thin authenticated wrapper around every Shiprocket call - callers pass
// the path relative to /v1/external and get back the parsed JSON body,
// or a ShiprocketError carrying the real status/body for the caller to
// decide how to surface.
export async function shiprocketRequest(
  supabase: SupabaseClient,
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<any> {
  const token = await getValidToken(supabase);
  const res = await fetch(`${BASE_URL}${path}`, {
    method: options.method ?? "GET",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error("Shiprocket API error", path, res.status, body);
    throw new ShiprocketError(res.status, `Shiprocket ${path} failed`, body);
  }
  return body;
}

// Test switch: every booking still runs for real (Shiprocket order, AWB,
// label; our tax invoice and e-way bill), but the courier is never asked to
// come. Live and staging share one Shiprocket account, so a staging test
// without this books a real pickup. Set SHIPROCKET_SKIP_PICKUP=true as a
// secret on the project that should not ship. Off when unset.
export function pickupSkipped(): boolean {
  return ["1", "true", "yes"].includes((Deno.env.get("SHIPROCKET_SKIP_PICKUP") ?? "").trim().toLowerCase());
}

// Written to shipments.status_raw so everyone looking at the booking can see
// no courier is coming. The UI matches on the prefix.
export const PICKUP_SKIPPED_NOTE = "Test booking - courier pickup not requested";

// The label for a shipment that already has its AWB. Needs no pickup.
// Best-effort: a missing label never fails a booking.
export async function generateLabel(supabase: SupabaseClient, shipmentId: number): Promise<string | null> {
  try {
    const result = await shiprocketRequest(supabase, "/courier/generate/label", {
      method: "POST",
      body: { shipment_id: [shipmentId] },
    });
    return result?.label_url || null;
  } catch (e) {
    console.error("generateLabel failed for shipment", shipmentId, errorMessage(e));
    return null;
  }
}

export interface CoarseStatus {
  shipmentStatus: string; // shipments.status enum value
  vendorOrderStatus: string | null; // vendor_orders.status value, or null to leave untouched (return-leg shipments)
}

// Shiprocket exposes status through at least three inconsistent numeric
// schemes across different API surfaces (per-scan "sr-status", order-level
// "status_code", and the webhook's own "current_status_id"/
// "shipment_status_id" - confirmed by reading real examples across their
// docs, not assumed). The human-readable status STRING is far more
// consistent, so that's the map key here. Anything not recognized falls
// into a safe non-terminal default rather than being silently dropped -
// the raw string and the full webhook payload are always persisted
// regardless (see shipment_events), so the map can be extended from real
// data as new statuses are actually seen.
const STATUS_MAP: Record<string, CoarseStatus> = {
  "NEW": { shipmentStatus: "pending", vendorOrderStatus: "confirmed" },
  "MANIFEST GENERATED": { shipmentStatus: "awb_assigned", vendorOrderStatus: "confirmed" },
  "OUT FOR PICKUP": { shipmentStatus: "pickup_scheduled", vendorOrderStatus: "confirmed" },
  "PICKED UP": { shipmentStatus: "picked_up", vendorOrderStatus: "processing" },
  "SHIPPED": { shipmentStatus: "in_transit", vendorOrderStatus: "shipped" },
  "IN TRANSIT": { shipmentStatus: "in_transit", vendorOrderStatus: "shipped" },
  "REACHED AT DESTINATION HUB": { shipmentStatus: "in_transit", vendorOrderStatus: "shipped" },
  "OUT FOR DELIVERY": { shipmentStatus: "out_for_delivery", vendorOrderStatus: "out_for_delivery" },
  "DELIVERED": { shipmentStatus: "delivered", vendorOrderStatus: "delivered" },
  "UNDELIVERED": { shipmentStatus: "ndr", vendorOrderStatus: "ndr" },
  // A courier-side cancellation (e.g. Shiprocket auto-cancelling after
  // repeated failed pickups) kills the booking, not the customer's order -
  // same rule as shiprocket-cancel-shipment. The order stays shippable so
  // the vendor can book again; a real order cancellation only ever comes
  // from cancel-order-items, with its own refund handling.
  "CANCELED": { shipmentStatus: "cancelled", vendorOrderStatus: null },
  "CANCELLED": { shipmentStatus: "cancelled", vendorOrderStatus: null },
  "RETURN PENDING": { shipmentStatus: "pending", vendorOrderStatus: null },
  // A reverse pickup (customer return) reports its own "RETURN ..." strings,
  // not the forward ones (seen on stage, Dec 2026: "RETURN IN TRANSIT",
  // "RETURN DELIVERED"). Unmapped, "RETURN DELIVERED" fell to the in_transit
  // default and the return never reached at_warehouse, so the warehouse had
  // no Confirm receipt button. No boutique order status on these legs.
  "RETURN PICKED UP": { shipmentStatus: "picked_up", vendorOrderStatus: null },
  "RETURN IN TRANSIT": { shipmentStatus: "in_transit", vendorOrderStatus: null },
  "RETURN OUT FOR DELIVERY": { shipmentStatus: "out_for_delivery", vendorOrderStatus: null },
  "RETURN DELIVERED": { shipmentStatus: "delivered", vendorOrderStatus: null },
  "LOST": { shipmentStatus: "lost", vendorOrderStatus: null },
};

const DEFAULT_STATUS: CoarseStatus = { shipmentStatus: "in_transit", vendorOrderStatus: null };

export function mapShiprocketStatus(rawStatus: string): CoarseStatus {
  const normalized = (rawStatus || "").trim().toUpperCase();
  if (STATUS_MAP[normalized]) return STATUS_MAP[normalized];
  if (normalized.includes("RTO")) return { shipmentStatus: "rto", vendorOrderStatus: "returned" };
  if (normalized.includes("NDR")) return { shipmentStatus: "ndr", vendorOrderStatus: "ndr" };
  // Shiprocket's activity labels are free text ("Shipment Cancelled - User
  // Reason : Auto Cancelled By Sr"), not the bare CANCELED key above, so a
  // cancellation has to be matched by substring or it silently falls through
  // to in_transit and the vendor still sees the last pickup-stage status.
  if (normalized.includes("CANCEL")) return { shipmentStatus: "cancelled", vendorOrderStatus: null };
  // "Pickup Scheduled", "Manifest Generated And Pickup Scheduled", "Pickup
  // Exception", "Pickup Rescheduled"... - nothing has left the vendor yet,
  // so these must not fall through to the in_transit default. ("PICKED UP"
  // is matched exactly above and doesn't contain "PICKUP".)
  if (normalized.includes("PICKUP")) return { shipmentStatus: "pickup_scheduled", vendorOrderStatus: null };
  return DEFAULT_STATUS;
}

export interface VendorAddress {
  address_line1?: string;
  address_line2?: string;
  city?: string;
  state?: string;
  pincode?: string;
  country?: string;
}

// Registers a vendor's address as a Shiprocket pickup location if it
// isn't already, adopting an existing same-named registration if a
// prior attempt partially succeeded. Returns the pickup location name.
// Shared between the standalone registration function and "Ship Now",
// which needs this to happen inline the first time a vendor ships.
export interface PickupLocation {
  name: string;
  id: number | null;
}

export async function ensurePickupLocation(
  supabase: SupabaseClient,
  vendor: {
    id: string;
    slug: string;
    name: string;
    contact_email: string | null;
    contact_phone: string | null;
    address: VendorAddress | null;
    shiprocket_pickup_location: string | null;
    shiprocket_pickup_id?: number | null;
  },
): Promise<PickupLocation> {
  return registerPickupLocation(supabase, {
    table: "vendors",
    id: vendor.id,
    baseName: vendor.slug,
    name: vendor.name,
    email: vendor.contact_email,
    phone: vendor.contact_phone,
    address: vendor.address,
    registered: vendor.shiprocket_pickup_location,
    registeredId: vendor.shiprocket_pickup_id ?? null,
    label: "Vendor",
  });
}

export interface WarehouseRow {
  id: string;
  code: string;
  name: string;
  contact_name: string;
  contact_phone: string;
  contact_email: string;
  address: VendorAddress;
  shiprocket_pickup_location: string | null;
  shiprocket_pickup_id: number | null;
}

export const WAREHOUSE_COLUMNS =
  "id, code, name, contact_name, contact_phone, contact_email, address, shiprocket_pickup_location, shiprocket_pickup_id";

// The AllBoutiqs warehouse as a Shiprocket pickup location - parcels to the
// customer and back to boutiques leave from here.
export async function ensureWarehousePickupLocation(
  supabase: SupabaseClient,
  warehouse: WarehouseRow,
): Promise<PickupLocation> {
  return registerPickupLocation(supabase, {
    table: "warehouses",
    id: warehouse.id,
    baseName: `allboutiqs-${warehouse.code.toLowerCase()}`,
    // Shiprocket prints this as the sender on the label.
    name: warehouse.contact_name,
    email: warehouse.contact_email,
    phone: warehouse.contact_phone,
    address: warehouse.address,
    registered: warehouse.shiprocket_pickup_location,
    registeredId: warehouse.shiprocket_pickup_id,
    label: "Warehouse",
  });
}

async function registerPickupLocation(
  supabase: SupabaseClient,
  entity: {
    table: "vendors" | "warehouses";
    id: string;
    baseName: string;
    name: string;
    email: string | null;
    phone: string | null;
    address: VendorAddress | null;
    registered: string | null;
    registeredId: number | null;
    label: string;
  },
): Promise<PickupLocation> {
  if (entity.registered) {
    return { name: entity.registered, id: entity.registeredId };
  }

  const address = entity.address ?? {};
  const missing = ["address_line1", "city", "state", "pincode"].filter(
    (f) => !(address as Record<string, string>)[f]?.trim(),
  );
  if (missing.length > 0 || !entity.phone?.trim()) {
    throw new Error(
      `${entity.label} address is incomplete - missing: ${[...missing, ...(!entity.phone?.trim() ? ["contact_phone"] : [])].join(", ")}`,
    );
  }

  const existing = await shiprocketRequest(supabase, "/settings/company/pickup");
  const existingLocations: any[] = existing?.data?.shipping_address ?? [];
  // Stage shares live's Shiprocket account, so its locations carry a prefix
  // (SHIPROCKET_LOCATION_PREFIX=stage-) and never reuse or shadow a live
  // one with the same name (both have a warehouse coded DEESA). Unset on
  // live, so live's names don't change.
  const prefix = (Deno.env.get("SHIPROCKET_LOCATION_PREFIX") ?? "").trim();
  const baseName = `${prefix}${entity.baseName}`;
  const sameName = existingLocations.find((p) => p.pickup_location === baseName);

  // Shiprocket has no "update pickup address" API at all (confirmed
  // absent from their full endpoint list) - only create and list. So a
  // same-named registration is only safe to reuse if its address still
  // actually matches; otherwise it's a stale leftover from before the
  // vendor's address changed, and reusing it would silently ship from
  // the wrong address. Confirmed live: exactly this happened for a real
  // vendor after they corrected their pincode in Store Settings.
  const addressMatches = (loc: any) =>
    (loc.pin_code || "") === (address.pincode || "").trim() &&
    (loc.address || "") === (address.address_line1 || "").trim();

  let pickupLocationName = baseName;
  let pickupId: number | null = null;

  if (sameName && addressMatches(sameName)) {
    pickupId = toIntOrNull(sameName.id);
  } else {
    if (sameName) {
      // Base name is taken by a stale address - disambiguate rather
      // than silently pointing at it or erroring out.
      const takenNames = new Set(existingLocations.map((p) => p.pickup_location));
      let suffix = 2;
      while (takenNames.has(`${baseName}-${suffix}`)) suffix++;
      pickupLocationName = `${baseName}-${suffix}`;
    }
    const created = await shiprocketRequest(supabase, "/settings/company/addpickup", {
      method: "POST",
      body: {
        pickup_location: pickupLocationName,
        name: entity.name,
        email: entity.email || "orders@allboutiqs.com",
        phone: entity.phone,
        address: address.address_line1,
        address_2: address.address_line2 || "",
        city: address.city,
        state: address.state,
        country: address.country || "India",
        pin_code: address.pincode,
      },
    });
    pickupId = toIntOrNull(created?.pickup_id ?? created?.address?.id);
  }

  const { error } = await supabase
    .from(entity.table)
    .update({
      shiprocket_pickup_location: pickupLocationName,
      shiprocket_pickup_id: pickupId,
      shiprocket_pickup_registered_at: new Date().toISOString(),
    })
    .eq("id", entity.id);
  if (error) throw error;

  return { name: pickupLocationName, id: pickupId };
}

// Shiprocket's webhook `current_timestamp` field is "DD MM YYYY HH:mm:ss"
// (confirmed against a real sample payload from their own docs) -
// inconsistent with every OTHER date field in the very same payload
// (pickup_scheduled_date etc use "YYYY-MM-DD HH:mm:ss"). Confirmed live:
// naively treating it as ISO-ish throws "Invalid time value" and 500s the
// whole webhook. Never throws here - falls back to "now" on any
// unrecognized shape so a formatting surprise never drops a tracking event.
//
// Both shapes are Indian time with no zone: "01 12 2026 16:42:11" arrived
// at 11:12 UTC (stage, 2026-12-03). Read without a zone, the edge runtime
// took it as UTC, so every event time was 5h30m late in the timeline. A
// value that carries its own zone is taken as it is.
const SHIPROCKET_ZONE = "+05:30";

export function parseShiprocketTimestamp(raw: string | undefined): string {
  if (!raw) return new Date().toISOString();
  const value = raw.trim();

  const ddMmYyyy = value.match(/^(\d{2}) (\d{2}) (\d{4}) (\d{2}:\d{2}:\d{2})$/);
  if (ddMmYyyy) {
    const [, dd, mm, yyyy, time] = ddMmYyyy;
    const parsed = new Date(`${yyyy}-${mm}-${dd}T${time}${SHIPROCKET_ZONE}`);
    if (!isNaN(parsed.getTime())) return parsed.toISOString();
  }

  const iso = value.replace(" ", "T");
  const zoneless = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(iso);
  const isoAttempt = new Date(zoneless ? `${iso}${SHIPROCKET_ZONE}` : iso);
  if (!isNaN(isoAttempt.getTime())) return isoAttempt.toISOString();

  console.error("parseShiprocketTimestamp: unrecognized format, using now()", raw);
  return new Date().toISOString();
}

export interface ShiprocketScan {
  date?: string;
  activity?: string;
  location?: string;
}

// The newest scan of a tracking update. Shiprocket sends the parcel's whole
// scan history, oldest first, so scans[0] is the pickup scan: a DELIVERED
// event read from it showed the boutique's city ("Deesa_NeminathNagar_D,
// Manifested - Out for Pickup") although the parcel was delivered in
// Ahmedabad (stage, 2026-12-03). Picks the latest "YYYY-MM-DD HH:mm:ss" date
// rather than trusting the order; on a tie, or with no dates, the later one
// in the list wins.
export function latestShiprocketScan(scans: unknown): ShiprocketScan | null {
  if (!Array.isArray(scans)) return null;
  let latest: ShiprocketScan | null = null;
  for (const scan of scans) {
    if (!scan || typeof scan !== "object") continue;
    const s = scan as ShiprocketScan;
    if (!latest || String(s.date ?? "") >= String(latest.date ?? "")) latest = s;
  }
  return latest;
}

// Parcel weight default used whenever a product hasn't set its own -
// reasonable for folded apparel. Never blocks a serviceability check or a
// real shipment on missing data. Shared by both the courier-rate check
// and the actual "Ship Now" booking so they always agree on weight.
export const DEFAULT_ITEM_WEIGHT_GRAMS = 300;

export async function computeTotalWeightKg(
  supabase: SupabaseClient,
  items: { product_id: string; quantity: number }[],
): Promise<number> {
  const productIds = items.map((i) => i.product_id).filter(Boolean);
  const { data: products } = await supabase.from("products").select("id, weight_grams").in("id", productIds);
  const weightByProductId = new Map((products ?? []).map((p) => [p.id, p.weight_grams]));
  const totalGrams = items.reduce((sum, item) => {
    const perUnit = weightByProductId.get(item.product_id) ?? DEFAULT_ITEM_WEIGHT_GRAMS;
    return sum + perUnit * item.quantity;
  }, 0);
  return Math.max(totalGrams / 1000, 0.1);
}

export interface CourierOption {
  courierId: number;
  courierName: string;
  // Full breakdown, all straight from Shiprocket's own response - a vendor
  // pulling up Shiprocket's own rate calculator for the same route should
  // see these exact same component numbers, not just a single total that
  // can't be cross-checked.
  // freightCharge + coverageCharge + codCharges + serviceFee = rate.
  freightCharge: number;
  // Shiprocket's charge on the parcel's value (their `coverage_charges`,
  // shipment cover), taken from the wallet with the freight when the AWB is
  // assigned. Only quoted when the value is sent (declared_value) - without
  // it the quote showed ₹49.72 + ₹5 while ₹421.42 was taken for a ₹23,600
  // parcel (₹371.70 of it coverage), 24 Nov 2026.
  coverageCharge: number;
  codCharges: number;
  // Shiprocket's own dashboard shows this as a separate "Smart Order" line
  // (their real per-shipment SMS/tracking-update service) on top of
  // freight - their `/courier/serviceability` response calls the same
  // number `whatsapp_charges` and it is NOT folded into their own `rate`
  // field, so it has to be added in here or the total silently understates
  // what a vendor will see if they check Shiprocket's calculator directly
  // (confirmed by reconciling a real example: 47.36 freight + 5 service =
  // 52.36, exactly matching Shiprocket's own displayed total for that route).
  serviceFee: number;
  rate: number;
  // Shiprocket's own 0-5 reliability rating for this courier on this route
  // (their "Radar" system) - null if they didn't return one.
  rating: number | null;
  // Shiprocket's own API returns couriers in their own recommended order
  // (confirmed: their dashboard's "Recommended" badge sits on whichever
  // courier is first in this same response) - captured before this
  // function's own price sort reorders the list for display.
  recommended: boolean;
  etd: string | null;
  // Courier days door to door, from Shiprocket's estimated_delivery_days (or
  // worked out from etd) - what the warehouse-route delivery estimate adds up.
  estimatedDays: number | null;
}

function courierDays(c: any): number | null {
  const days = Number(c.estimated_delivery_days);
  if (Number.isFinite(days) && days > 0) return Math.round(days);
  if (c.etd) {
    const etd = new Date(c.etd);
    if (!isNaN(etd.getTime())) {
      const diff = Math.ceil((etd.getTime() - Date.now()) / 86_400_000);
      if (diff > 0) return diff;
    }
  }
  return null;
}

// Real courier names/rates/ETDs for this pickup->delivery route, straight
// from Shiprocket's own serviceability check - lets the vendor actually
// pick a courier and see the fare instead of Shiprocket auto-assigning
// one silently. Sorted cheapest first (their own recommendation is kept
// as a separate flag rather than dictating the display order).
export async function checkCourierServiceability(
  supabase: SupabaseClient,
  // declaredValue: the parcel's value, the same amount the booking sends as
  // sub_total - Shiprocket's coverage charge and a courier's COD charge are
  // shares of it, so without it the rate is understated. Send it wherever a
  // rate is shown or recorded.
  // size: the parcel's box, as the booking sends it - a big box is charged
  // by its volume, so without it the rate is understated too.
  params: {
    pickupPincode: string;
    deliveryPincode: string;
    cod: boolean;
    weightKg: number;
    declaredValue?: number;
    size?: { lengthCm: number; breadthCm: number; heightCm: number } | null;
  },
): Promise<CourierOption[]> {
  const result = await shiprocketRequest(
    supabase,
    `/courier/serviceability/?pickup_postcode=${encodeURIComponent(params.pickupPincode)}` +
      `&delivery_postcode=${encodeURIComponent(params.deliveryPincode)}` +
      `&cod=${params.cod ? 1 : 0}&weight=${params.weightKg}` +
      (params.declaredValue ? `&declared_value=${Math.ceil(params.declaredValue)}` : "") +
      (params.size
        ? `&length=${Math.ceil(params.size.lengthCm)}&breadth=${Math.ceil(params.size.breadthCm)}&height=${Math.ceil(params.size.heightCm)}`
        : ""),
  );

  const companies = result?.data?.available_courier_companies ?? [];
  const options: CourierOption[] = companies
    .filter((c: any) => !c.blocked)
    .map((c: any, index: number) => {
      const freightCharge = Number(c.freight_charge ?? 0);
      const coverageCharge = Number(c.coverage_charges ?? 0) || 0;
      const codCharges = Number(c.cod_charges ?? 0);
      const serviceFee = Number(c.whatsapp_charges ?? 0);
      return {
        courierId: c.courier_company_id,
        courierName: c.courier_name,
        freightCharge,
        coverageCharge,
        codCharges,
        serviceFee,
        rate: Math.round((freightCharge + coverageCharge + codCharges + serviceFee) * 100) / 100,
        rating: typeof c.rating === "number" ? c.rating : null,
        recommended: index === 0,
        etd: c.etd ?? null,
        estimatedDays: courierDays(c),
      };
    });
  options.sort((a, b) => a.rate - b.rate);
  return options;
}

// Courier days for a route as the delivery estimate uses them: Shiprocket's
// recommended courier, falling back to the fastest one that gave a figure.
export function routeTransitDays(couriers: CourierOption[]): number | null {
  const recommended = couriers.find((c) => c.recommended && c.estimatedDays != null);
  if (recommended) return recommended.estimatedDays;
  const known = couriers.map((c) => c.estimatedDays).filter((d): d is number => d != null);
  return known.length ? Math.min(...known) : null;
}

// The fare of the courier actually booked, for the shipment's cost record -
// with declaredValue (the booking's sub_total) it includes Shiprocket's
// coverage charge, so it matches what the wallet is charged.
// Best-effort: a failed lookup never blocks a booking.
export async function bookedCourierCost(
  supabase: SupabaseClient,
  params: {
    pickupPincode: string;
    deliveryPincode: string;
    cod: boolean;
    weightKg: number;
    courierId: number | null;
    declaredValue?: number;
    size?: { lengthCm: number; breadthCm: number; heightCm: number } | null;
  },
): Promise<number | null> {
  if (!params.courierId || !params.pickupPincode || !params.deliveryPincode) return null;
  try {
    const couriers = await checkCourierServiceability(supabase, params);
    return couriers.find((c) => c.courierId === params.courierId)?.rate ?? null;
  } catch (e) {
    console.error("bookedCourierCost: rate lookup failed", errorMessage(e));
    return null;
  }
}

export interface Consignee {
  name: string;
  email: string;
  phone: string;
  address: VendorAddress;
}

export interface ForwardBookingItem {
  name: string;
  sku: string;
  units: number;
  selling_price: number;
  // The product, for its HSN code on the label.
  productId: string | null;
}

// Each product's HSN code: its category's, the same one the tax invoice
// uses. Products whose category has none are left out.
export async function productHsnCodes(
  supabase: SupabaseClient,
  productIds: (string | null | undefined)[],
): Promise<Map<string, string>> {
  const ids = [...new Set(productIds.filter((id): id is string => !!id))];
  if (!ids.length) return new Map();
  const { data, error } = await supabase.from("products").select("id, categories(hsn_codes(code))").in("id", ids);
  if (error) throw error;
  const codes = new Map<string, string>();
  for (const p of (data ?? []) as any[]) {
    const code = p.categories?.hsn_codes?.code;
    if (code) codes.set(String(p.id), String(code));
  }
  return codes;
}

// Each line's GST %, by the tax invoice's rule (gst_rate_for): its HSN
// code's rate, the higher one when the price without GST is over the code's
// price limit (apparel: 5% up to Rs 2,500 a piece, 18% above). 0 when the
// product has no HSN code (requireHsnCodes stops those first).
export async function productGstRates(
  supabase: SupabaseClient,
  lines: { productId: string | null; selling_price: number }[],
): Promise<number[]> {
  const ids = [...new Set(lines.map((l) => l.productId).filter((id): id is string => !!id))];
  if (!ids.length) return lines.map(() => 0);
  const { data, error } = await supabase
    .from("products")
    .select("id, categories(hsn_codes(gst_rate, price_limit, gst_rate_above_limit))")
    .in("id", ids);
  if (error) throw error;
  const hsnByProduct = new Map((data ?? []).map((p: any) => [String(p.id), p.categories?.hsn_codes ?? null]));
  return lines.map((l) => {
    const h = l.productId ? hsnByProduct.get(l.productId) : null;
    if (!h) return 0;
    const rate = Number(h.gst_rate ?? 0);
    if (h.price_limit == null) return rate;
    return Number(l.selling_price) / (1 + rate / 100) <= Number(h.price_limit)
      ? rate
      : Number(h.gst_rate_above_limit ?? rate);
  });
}

// The HSN code of every line, in order - the label always carries one
// (client, 7 Dec 2026: box 6, HSN, was empty on a label). A product without
// one stops the booking before anything reaches the courier, naming the
// product, as the tax invoice does.
export async function requireHsnCodes(
  supabase: SupabaseClient,
  lines: { productId: string | null; name: string }[],
): Promise<string[]> {
  const codes = await productHsnCodes(supabase, lines.map((l) => l.productId));
  const missing = [...new Set(lines.filter((l) => !l.productId || !codes.has(l.productId)).map((l) => `"${l.name}"`))];
  if (missing.length) {
    const names = missing.join(", ");
    throw new CourierError(
      `No HSN code for ${names} - set it on the product's category in Admin > Categories, then book again`,
      `${names} can't be booked yet: AllBoutiqs needs to add its HSN code. Please contact AllBoutiqs.`,
    );
  }
  return lines.map((l) => codes.get(l.productId!)!);
}

// The Order# on the courier label: our order number as customers and admins
// see it (#0805D610, sent without the #), then a short code for this booking
// (client, 7 Dec 2026: it showed a ~50-character id). Shiprocket treats the
// number as the booking's key - sending one again returns the earlier, maybe
// cancelled, order instead of making a new one - so each booking (every leg,
// every boutique part, every retry) needs its own: "0805D610-K3Z9Q".
export function courierOrderNumber(orderId: string): string {
  return `${orderId.slice(0, 8).toUpperCase()}-${Date.now().toString(36).slice(-5).toUpperCase()}`;
}

// An e-way bill as Shiprocket takes it with a booking: with ewaybill_no it
// refuses the order (422) unless ewaybill_url and ewaybill_invoice come too
// ("The ewaybill url field is required when ewaybill no is present." - live,
// 18 Nov 2026). url: a link to the portal's PDF; invoice: a link to the PDF
// of the document the e-way bill was made on (tax invoice or delivery
// challan) - not its number, which was refused with "Save Eway Bill Detail
// Error" (Shiprocket support, 10 Dec 2026).
export interface ShiprocketEwayBill {
  number: string;
  url: string;
  invoice: string;
}

export interface ForwardBookingResult {
  orderId: number | null;
  shipmentId: number | null;
  awbCode: string | null;
  courierId: number | null;
  courierName: string | null;
  labelUrl: string | null;
  manifestUrl: string | null;
  // False when SHIPROCKET_SKIP_PICKUP held the courier back.
  pickupRequested: boolean;
}

// One parcel from a registered pickup location to any address, booked with
// courier + pickup in one call (Shiprocket's Forward wrapper). Used by every
// outbound leg: boutique -> warehouse, warehouse -> customer, warehouse ->
// boutique, and the original boutique -> customer.
// The courier's own e-way bill limit (Rs 50,000) - a parcel over it needs
// the goods' GST even when no e-way bill came with it.
const EWAY_BILL_VALUE = 50000;

export async function bookForwardShipment(
  supabase: SupabaseClient,
  params: {
    channelOrderId: string;
    orderDate: string;
    pickupLocationName: string;
    consignee: Consignee;
    items: ForwardBookingItem[];
    cod: boolean;
    subTotal: number;
    shippingCharges: number;
    totalDiscount: number;
    weightKg: number;
    lengthCm: number;
    breadthCm: number;
    heightCm: number;
    courierId?: number | null;
    // Parcels over the e-way bill limit: Shiprocket prints it on the label
    // and passes it to the courier with the pickup. It takes one; a
    // warehouse parcel holding several boutiques' parts sends the first (all
    // printed copies go in the parcel - see the packing slip).
    ewayBill?: ShiprocketEwayBill | null;
    // Our tax invoice number, for the label's "Invoice No." in place of
    // Shiprocket's own series ("Retail00028") (client, 7 Dec 2026). A parcel
    // holding several boutiques' parts sends the first part's, like the
    // e-way bill. Unset = Shiprocket's own number stays.
    invoiceNumber?: string | null;
    // The sender name on the label ("Shipped By"), when it isn't AllBoutiqs
    // - the boutique, on its parcel to the warehouse (client, 7 Dec 2026:
    // the label said "Shipped By AllBoutiqs" over the boutique's address).
    // Sent as company_name ("Name of the company") and reseller_name ("To
    // display the vendor name on the label"), Shiprocket's two documented
    // fields for it. Unset = the Shiprocket account's company name.
    senderName?: string | null;
  },
): Promise<ForwardBookingResult> {
  const a = params.consignee.address;
  const requestPickup = !pickupSkipped();
  const hsnCodes = await requireHsnCodes(supabase, params.items);
  // Over the e-way bill limit the courier needs the goods' GST: Xpressbees
  // refused #366ABADD (Rs 50,500) with "CGST,IGST, SGST required if total
  // order value greater than 50K" (stage, 14 Dec 2026) while tax was 0. So
  // each item carries its rate there, by the invoice's rule; selling_price
  // stays the price with GST, as on the invoice and the e-way bill, so the
  // tax worked back from it matches them (50,500 at 18% = 42,796.61 + 7,703.39).
  // Below the limit tax stays 0, as before.
  const taxRates =
    params.ewayBill || params.subTotal > EWAY_BILL_VALUE ? await productGstRates(supabase, params.items) : null;
  const result = await shiprocketRequest(supabase, "/shipments/create/forward-shipment", {
    method: "POST",
    body: {
      mode: "Surface",
      request_pickup: requestPickup,
      print_label: true,
      // Shiprocket only manifests a shipment whose pickup has been requested.
      generate_manifest: requestPickup,
      order_id: params.channelOrderId,
      order_date: params.orderDate.slice(0, 19).replace("T", " "),
      pickup_location: params.pickupLocationName,
      billing_customer_name: params.consignee.name,
      billing_last_name: "",
      billing_address: a.address_line1,
      billing_address_2: a.address_line2 || "",
      billing_city: a.city,
      billing_state: a.state,
      billing_country: a.country || "India",
      billing_pincode: a.pincode,
      billing_email: params.consignee.email,
      billing_phone: params.consignee.phone,
      shipping_is_billing: "1",
      order_items: params.items.map((i, idx) => ({
        name: i.name,
        sku: i.sku,
        units: i.units,
        hsn: hsnCodes[idx],
        selling_price: i.selling_price,
        discount: "0",
        tax: taxRates ? String(taxRates[idx]) : "0",
      })),
      payment_method: params.cod ? "COD" : "PREPAID",
      shipping_charges: params.shippingCharges,
      total_discount: String(params.totalDiscount),
      sub_total: params.subTotal,
      weight: params.weightKg,
      length: params.lengthCm,
      breadth: params.breadthCm,
      height: params.heightCm,
      ...(params.courierId ? { courier_id: params.courierId } : {}),
      ...(params.ewayBill
        ? {
            ewaybill_no: params.ewayBill.number,
            ewaybill_url: params.ewayBill.url,
            ewaybill_invoice: params.ewayBill.invoice,
          }
        : {}),
      ...(params.invoiceNumber ? { invoice_number: params.invoiceNumber } : {}),
      ...(params.senderName?.trim()
        ? { company_name: params.senderName.trim(), reseller_name: params.senderName.trim() }
        : {}),
    },
  });

  // HTTP 200 even for a logical failure - status:1 is the real success signal.
  if (result.status !== 1) {
    // The whole answer, to see why (its error_message alone can be as vague
    // as "Save Eway Bill Detail Error").
    console.error("Shiprocket forward-shipment refused", params.channelOrderId, JSON.stringify(result));
    // The wrapper may have made the order - even assigned the courier - before
    // failing (e.g. at the e-way bill step): cancel it so a retry doesn't
    // leave a stray order, or freight taken for a parcel that never goes.
    await cancelRefusedBooking(supabase, result, params.channelOrderId);
    const reason = result.payload?.error_message || result.message || "Shiprocket rejected the shipment request";
    if (params.ewayBill && /eway/i.test(String(reason))) {
      const why =
        "Usually the number isn't on the government e-way bill portal yet, or the e-way bill's transporter isn't the courier - AllBoutiqs needs to check the e-way bill.";
      throw new CourierError(
        `${reason}: Shiprocket couldn't take e-way bill ${params.ewayBill.number}. ${why}`,
        `The courier couldn't take e-way bill ${params.ewayBill.number}. ${why}`,
      );
    }
    throw new Error(reason);
  }
  const p = result.payload;
  const shipmentId = toIntOrNull(p.shipment_id);
  const awbCode = p.awb_code || null;
  if (!awbCode) {
    // status:1 also comes back when Shiprocket made the order but assigned no
    // courier - seen 24 Nov 2026 with ₹88.99 left in the wallet (freight is
    // taken from it when the AWB is assigned). Such an order never moves, and
    // recording it showed "Courier assigned" with nothing booked. Cancel it
    // and say why instead, so Ship Now can simply be pressed again.
    console.error("Shiprocket forward-shipment assigned no courier", params.channelOrderId, JSON.stringify(result));
    await cancelRefusedBooking(supabase, result, params.channelOrderId);
    throw await noCourierError(supabase, p);
  }
  // The wrapper can come back with the AWB but no label - ask for it directly.
  const labelUrl = p.label_url || (shipmentId ? await generateLabel(supabase, shipmentId) : null);
  return {
    orderId: toIntOrNull(p.order_id),
    shipmentId,
    awbCode,
    courierId: toIntOrNull(p.courier_company_id),
    courierName: p.courier_name ?? null,
    labelUrl,
    manifestUrl: p.manifest_url || null,
    pickupRequested: requestPickup,
  };
}

// Freight comes out of the Shiprocket wallet when a courier (AWB) is
// assigned; a booking the wallet can't cover gets no courier. Live and stage
// share the one account, so either can empty it. What it was seen to take
// (24 Nov 2026: ₹421-542 for a 0.5 kg parcel in one city, against a ₹49.72
// quote) is far above the serviceability rate, so the alert line sits well
// above one parcel. SHIPROCKET_WALLET_ALERT_BELOW overrides it.
function walletAlertBelow(): number {
  const v = Number(Deno.env.get("SHIPROCKET_WALLET_ALERT_BELOW"));
  return Number.isFinite(v) && v > 0 ? v : 2000;
}

// Best-effort: null when Shiprocket doesn't answer - never fails a booking.
export async function shiprocketWalletBalance(supabase: SupabaseClient): Promise<number | null> {
  try {
    const result = await shiprocketRequest(supabase, "/account/details/wallet-balance");
    const balance = Number(result?.data?.balance_amount);
    return Number.isFinite(balance) ? balance : null;
  } catch (e) {
    console.error("shiprocketWalletBalance failed", errorMessage(e));
    return null;
  }
}

// Only when a booking actually failed for it, at most once every 6 hours.
// The "running low" alert after a good booking is gone (user, 7 Dec 2026:
// it shouldn't come).
async function alertAdminsWallet(supabase: SupabaseClient, balance: number) {
  const type = "shiprocket_wallet_empty";
  try {
    const since = new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString();
    const { data: recent } = await supabase
      .from("notifications")
      .select("id")
      .eq("type", type)
      .gte("created_at", since)
      .limit(1);
    if (recent?.length) return;
    await notifyAllAdmins(supabase, {
      type,
      title: "Shiprocket wallet too low - bookings are failing",
      body:
        `The Shiprocket wallet has ${money(balance)} left. ` +
        "A booking just got no courier because the freight couldn't be taken from it. " +
        "Recharge it in Shiprocket (live and stage share this account).",
      link: "/admin?tab=orders",
    });
  } catch (e) {
    console.error("alertAdminsWallet failed", errorMessage(e));
  }
}

// What the person pressing Ship Now is told when Shiprocket assigned no
// courier. A boutique hears it without the wallet or Shiprocket's name.
async function noCourierError(
  supabase: SupabaseClient,
  payload: { awb_assign_error?: string; error_message?: string } | undefined,
): Promise<CourierError> {
  const balance = await shiprocketWalletBalance(supabase);
  if (balance !== null && balance < walletAlertBelow()) {
    await alertAdminsWallet(supabase, balance);
    return new CourierError(
      `Shiprocket didn't assign a courier: its wallet has ${money(balance)} left, not enough for the freight. ` +
        "AllBoutiqs has been told to recharge it. Nothing was booked - press Ship Now again once that's done.",
      "No courier could be assigned to this parcel right now. AllBoutiqs has been told and is sorting it out. " +
        "Nothing was booked - press Ship Now again in a little while.",
    );
  }
  const reason = payload?.awb_assign_error || payload?.error_message || "";
  const safeReason = boutiqueSafe(reason);
  return new CourierError(
    `Shiprocket didn't assign a courier to this parcel${reason ? ` (${reason})` : ""}. Nothing was booked - try again, or pick another courier.`,
    `No courier was assigned to this parcel${safeReason ? ` (${safeReason})` : ""}. Nothing was booked - try again, or pick another courier.`,
  );
}

// Undoes whatever a refused booking left on Shiprocket. Its reply can carry
// only the shipment, not the order: 7 Dec 2026 (stage) the courier was
// assigned (AWB 90763639385, freight taken from the wallet), the e-way bill
// step then failed, the reply had no order_id - and nothing was cancelled.
// So: the order id from the reply, else from its shipment, else cancel the
// AWB itself. If an AWB is left that couldn't be cancelled, admins are told
// to cancel it by hand (the parcel isn't in our records, so nobody would).
async function cancelRefusedBooking(supabase: SupabaseClient, reply: any, reference: string) {
  const p = reply?.payload ?? {};
  let orderId = toIntOrNull(p.order_id ?? reply?.order_id);
  const shipmentId = toIntOrNull(p.shipment_id ?? reply?.shipment_id);
  const awb = String(p.awb_code ?? "").trim();
  if (!orderId && shipmentId) {
    try {
      const shipment = await shiprocketRequest(supabase, `/shipments/${shipmentId}`);
      orderId = toIntOrNull(shipment?.data?.order_id ?? shipment?.order_id);
    } catch (e) {
      console.error("cancelRefusedBooking: shipment lookup failed", shipmentId, errorMessage(e));
    }
  }
  let cancelled = false;
  if (orderId) {
    try {
      await shiprocketRequest(supabase, "/orders/cancel", { method: "POST", body: { ids: [orderId] } });
      cancelled = true;
    } catch (e) {
      console.error("cancelRefusedBooking: order cancel failed", orderId, errorMessage(e));
    }
  }
  if (!cancelled && awb) {
    try {
      await shiprocketRequest(supabase, "/orders/cancel/shipment/awbs", { method: "POST", body: { awbs: [awb] } });
      cancelled = true;
    } catch (e) {
      console.error("cancelRefusedBooking: AWB cancel failed", awb, errorMessage(e));
    }
  }
  if (!cancelled && awb) {
    try {
      await notifyAllAdmins(supabase, {
        type: "shiprocket_booking_left_open",
        title: "Cancel a half-made courier booking",
        body:
          `A booking (${reference}) was refused after Shiprocket had assigned AWB ${awb}, and it couldn't be cancelled automatically. ` +
          "Cancel that AWB in Shiprocket, or its freight stays taken from the wallet.",
        link: "/admin?tab=orders",
      });
    } catch (e) {
      console.error("cancelRefusedBooking: telling admins failed", errorMessage(e));
    }
  }
}

// A Shiprocket order exists but we failed to record it - cancel it back out
// so a retry doesn't leave a duplicate live booking.
export async function cancelOrphanedShiprocketOrder(supabase: SupabaseClient, shiprocketOrderId: number | null) {
  if (!shiprocketOrderId) return;
  try {
    await shiprocketRequest(supabase, "/orders/cancel", { method: "POST", body: { ids: [shiprocketOrderId] } });
  } catch (e) {
    console.error("cancelOrphanedShiprocketOrder failed", errorMessage(e));
  }
}

// Cancels any not-yet-picked-up booking (by shipments row) - deletes the row
// so the leg can be booked again. Returns false if the courier already has it.
export async function cancelBookingRow(
  supabase: SupabaseClient,
  shipment: { id: string; awb_code: string | null; shiprocket_order_id: number | null; status: string },
): Promise<boolean> {
  if (shipment.status !== "cancelled" && !NOT_YET_PICKED_UP_STATUSES.includes(shipment.status)) return false;
  if (shipment.shiprocket_order_id) {
    try {
      await shiprocketRequest(supabase, "/orders/cancel", { method: "POST", body: { ids: [shipment.shiprocket_order_id] } });
    } catch (e) {
      // Already cancelled on Shiprocket's side is fine; anything else is real.
      if (shipment.status !== "cancelled") throw e;
    }
  }
  await supabase.from("shipments").delete().eq("id", shipment.id);
  return true;
}

// Shiprocket's own responses sometimes carry "" (empty string) instead of
// null/omitted for a numeric field that didn't get populated (e.g. AWB
// assignment inside the Forward wrapper partially failing while order
// creation itself succeeded). `?? null` does NOT catch "" - only
// null/undefined - so it was passed straight through into an
// integer/bigint column, which Postgres rejects with
// 'invalid input syntax for type integer: ""'. Confirmed as a real,
// reproducible bug from a live "Confirm & Ship" attempt, not a guess.
export function toIntOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export const NOT_YET_PICKED_UP_STATUSES = ["pending", "awb_assigned", "pickup_scheduled"];

export interface ShiprocketCancelResult {
  attempted: boolean; // was there actually a shipment to try cancelling?
  alreadyPickedUp: boolean; // shipment existed but is past the point Shiprocket allows a clean cancel
  shipmentCancelled: boolean; // did we actually cancel/remove the shipments row
}

export interface CancelShiprocketShipmentOptions {
  // Change Courier (shiprocket-cancel-shipment's admin/vendor "redo the
  // booking" path) deletes the row so a fresh Ship Now finds nothing and
  // books genuinely new - there's no order-level cancellation to keep a
  // record of, the booking was simply a mistake to correct. A real
  // cancellation (the default - customer self-service, or admin's own
  // "Cancel Order") keeps the row marked cancelled instead, preserving the
  // audit trail of what was booked before the order was actually cancelled.
  deleteOnCancel?: boolean;
}

// Cancels a vendor_order's forward shipment on Shiprocket's side, if one
// exists and hasn't been picked up yet. Deliberately does NOT touch
// vendor_orders.status itself - callers own that, since they differ on
// what "already picked up" should mean: shiprocket-cancel-shipment (admin/
// vendor path) refuses outright, cancel-order-items (customer path)
// proceeds anyway as a best-effort cancel - the courier booking can't be
// undone, but the customer's cancellation/refund still goes through.
export async function cancelShiprocketShipment(
  supabase: SupabaseClient,
  vendorOrderId: string,
  options: CancelShiprocketShipmentOptions = {},
): Promise<ShiprocketCancelResult> {
  // The boutique's own outbound parcel: straight to the customer, or to the
  // warehouse on the warehouse route (not an exchange replacement).
  const { data: shipment } = await supabase
    .from("shipments")
    .select("id, awb_code, shiprocket_order_id, status")
    .eq("vendor_order_id", vendorOrderId)
    .in("shipment_type", ["forward", "to_warehouse"])
    .is("return_request_id", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!shipment) {
    return { attempted: false, alreadyPickedUp: false, shipmentCancelled: false };
  }

  const realCancellation = !options.deleteOnCancel;

  // Booking already dead (courier auto-cancelled it) - Shiprocket leaves
  // that order sitting open as NEW, so a real cancellation closes it too.
  if (shipment.status === "cancelled") {
    if (realCancellation && shipment.shiprocket_order_id) {
      await shiprocketRequest(supabase, "/orders/cancel", {
        method: "POST",
        body: { ids: [shipment.shiprocket_order_id] },
      });
    } else if (options.deleteOnCancel) {
      await supabase.from("shipments").delete().eq("id", shipment.id);
    }
    return { attempted: true, alreadyPickedUp: false, shipmentCancelled: true };
  }

  if (!NOT_YET_PICKED_UP_STATUSES.includes(shipment.status)) {
    return { attempted: true, alreadyPickedUp: true, shipmentCancelled: false };
  }

  // A real cancellation cancels the whole Shiprocket order (which also
  // cancels its AWB and refunds the freight to the wallet). Cancelling only
  // the AWB is for re-booking: it leaves the order open as NEW in the
  // Shiprocket panel - and was refused outright for a "pickup exception"
  // shipment, which is how a customer-cancelled order stayed live.
  if (realCancellation && shipment.shiprocket_order_id) {
    await shiprocketRequest(supabase, "/orders/cancel", {
      method: "POST",
      body: { ids: [shipment.shiprocket_order_id] },
    });
  } else if (shipment.awb_code) {
    await shiprocketRequest(supabase, "/orders/cancel/shipment/awbs", {
      method: "POST",
      body: { awbs: [shipment.awb_code] },
    });
  } else if (shipment.shiprocket_order_id) {
    await shiprocketRequest(supabase, "/orders/cancel", {
      method: "POST",
      body: { ids: [shipment.shiprocket_order_id] },
    });
  }

  if (options.deleteOnCancel) {
    // shipment_events has ON DELETE CASCADE on shipment_id - no orphans.
    await supabase.from("shipments").delete().eq("id", shipment.id);
  } else {
    await supabase.from("shipments").update({ status: "cancelled" }).eq("id", shipment.id);
  }
  return { attempted: true, alreadyPickedUp: false, shipmentCancelled: true };
}

// Who may book the reverse pickup for a return/exchange: admins always; the
// owning boutique's members once the request is approved (they decide
// requests first under the boutique-first return workflow).
export async function canBookReturnPickup(
  supabase: SupabaseClient,
  userId: string,
  returnRequestId: string,
): Promise<boolean> {
  if (await isAdmin(supabase, userId)) return true;
  const { data: rr } = await supabase
    .from("return_requests")
    .select("status")
    .eq("id", returnRequestId)
    .maybeSingle();
  if (rr?.status !== "approved") return false;
  const { data: vendorId } = await supabase.rpc("return_request_sole_vendor", { _request_id: returnRequestId });
  return !!vendorId && (await isVendorMember(supabase, userId, vendorId as string));
}
