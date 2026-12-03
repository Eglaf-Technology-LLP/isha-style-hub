import type { WhDispatch, WhVendorOrder } from "@/hooks/useWarehouseData";
import type { WarehouseData } from "./shared";

// What each warehouse tab lists. The tabs and their counts on
// pages/Warehouse.tsx use the same functions, so a count is always the
// length of its list (client, 2 Dec 2026: Incoming counted 1 and listed 5;
// Pack & ship listed orders only waiting for inspection).

const ON_THE_WAY = ["pending", "confirmed", "processing", "in_transit_to_warehouse"];

// Waiting on the boutique: confirmed, or not even that yet.
const BOUTIQUE_TO_SEND = ["pending", "confirmed"];

// Boutique parcels really on their way: the boutique has booked the courier
// to the warehouse (a part only confirmed, with no courier yet, isn't coming
// yet), and a cancelled part whose parcel was already moving.
//
// A part sent back to "confirmed" after failing inspection (admin asked for
// a replacement) still has its first courier, delivered, as its latest. That
// parcel is the rejected item going back, not a replacement on its way: it
// listed as incoming with a Receive button, and receiving it put B5DC5484
// back in inspection with no replacement sent (stage, 2026-12-03). It lists
// again once the boutique books the replacement's courier.
export function incomingRows(data: WarehouseData): WhVendorOrder[] {
  return data.vendorOrders
    .filter((vo) => {
      if (!vo.inbound) return false;
      if (ON_THE_WAY.includes(vo.status)) {
        if (vo.inbound.status === "cancelled") return false;
        return !(vo.inbound.status === "delivered" && BOUTIQUE_TO_SEND.includes(vo.status));
      }
      return (
        vo.status === "cancelled" &&
        !vo.received_at_warehouse_at &&
        ["picked_up", "in_transit", "out_for_delivery", "delivered"].includes(vo.inbound.status)
      );
    })
    .sort((a, b) => (a.expected_at_warehouse_on ?? "9999").localeCompare(b.expected_at_warehouse_on ?? "9999"));
}

// Parts in and waiting for inspection, and ones that failed it.
export const inspectRows = (data: WarehouseData): WhVendorOrder[] =>
  data.vendorOrders
    .filter((vo) => (vo.status === "at_warehouse" && vo.qc_status !== "passed" && !vo.dispatch_id) || vo.status === "qc_failed")
    .sort((a, b) => (a.arrived_at_warehouse_at ?? a.updated_at).localeCompare(b.arrived_at_warehouse_at ?? b.updated_at));

// Orders with something to ship: a part in and passed, or a packed parcel to
// book. Parts only waiting for inspection stay in Receive & inspect.
export const packOrderIds = (data: WarehouseData): string[] => [
  ...new Set([
    ...data.vendorOrders
      .filter((vo) => vo.status === "at_warehouse" && vo.qc_status === "passed" && !vo.dispatch_id)
      .map((vo) => vo.order_id),
    ...data.dispatches.filter((d) => d.status === "packing").map((d) => d.order_id),
  ]),
];

// Parcels that have left (or are booked to leave) the warehouse.
export const dispatchedRows = (data: WarehouseData): WhDispatch[] => data.dispatches.filter((d) => d.status !== "packing");
