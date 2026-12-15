import { useState, useEffect, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { startOfDay, startOfWeek, startOfMonth, subDays, format, parseISO } from "date-fns";

// Cash on Delivery, or an online payment that went through.
const PLACED_ORDERS = "payment_method.eq.cod,payment_status.in.(paid,refunded)";

export interface DailySales {
  date: string;
  revenue: number;
  orders: number;
}

export interface ProductSales {
  productId: string;
  productName: string;
  quantity: number;
  revenue: number;
}

export interface CategoryPerformance {
  categoryId: string;
  categoryName: string;
  revenue: number;
  orders: number;
}

export interface AnalyticsData {
  totalRevenue: number;
  totalOrders: number;
  averageOrderValue: number;
  dailySales: DailySales[];
  topProducts: ProductSales[];
  categoryPerformance: CategoryPerformance[];
  // Every status the orders are in, with how many, so the Order Status box
  // adds up to Total Orders (client, 14 Dec 2026 C4: it showed only Pending,
  // Delivered and Cancelled - 10 of Shakti's 15).
  statusCounts: StatusCount[];
  revenueGrowth: number;
  ordersGrowth: number;
}

export interface StatusCount {
  status: string;
  count: number;
}

// The order's journey, for listing the statuses in that order; any other
// status comes after these.
const STATUS_ORDER = [
  "pending",
  "confirmed",
  "processing",
  "in_transit_to_warehouse",
  "at_warehouse",
  "qc_failed",
  "shipped",
  "out_for_delivery",
  "ndr",
  "delivered",
  "returned",
  "cancelled",
];

export function countByStatus(statuses: string[]): StatusCount[] {
  const counts = new Map<string, number>();
  statuses.forEach((s) => counts.set(s, (counts.get(s) ?? 0) + 1));
  const rank = (s: string) => {
    const i = STATUS_ORDER.indexOf(s);
    return i === -1 ? STATUS_ORDER.length : i;
  };
  return [...counts.entries()]
    .map(([status, count]) => ({ status, count }))
    .sort((a, b) => rank(a.status) - rank(b.status) || a.status.localeCompare(b.status));
}

export type AnalyticsGroupBy = "day" | "week" | "month";

export function useAnalytics(
  dateRange: "7d" | "30d" | "90d" = "30d",
  groupBy: AnalyticsGroupBy = "day",
) {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);

  const dateFilter = useMemo(() => {
    const now = new Date();
    switch (dateRange) {
      case "7d":
        return subDays(now, 7);
      case "30d":
        return subDays(now, 30);
      case "90d":
        return subDays(now, 90);
      default:
        return subDays(now, 30);
    }
  }, [dateRange]);

  const previousPeriodStart = useMemo(() => {
    const days = dateRange === "7d" ? 7 : dateRange === "30d" ? 30 : 90;
    return subDays(dateFilter, days);
  }, [dateFilter, dateRange]);

  useEffect(() => {
    fetchAnalytics();
  }, [dateRange, groupBy]);

  const fetchAnalytics = async () => {
    setLoading(true);
    try {
      // Fetch orders within date range (an online checkout that was never
      // paid isn't an order)
      const { data: orders, error: ordersError } = await supabase
        .from("orders")
        .select("*")
        .or(PLACED_ORDERS)
        .gte("created_at", dateFilter.toISOString());

      if (ordersError) throw ordersError;

      // Fetch previous period orders for growth calculation
      const { data: previousOrders, error: prevError } = await supabase
        .from("orders")
        .select("*")
        .or(PLACED_ORDERS)
        .gte("created_at", previousPeriodStart.toISOString())
        .lt("created_at", dateFilter.toISOString());

      if (prevError) throw prevError;

      // Each order's boutique parts: what the customer kept (cancelled parts
      // and returned pieces out), as Admin > Dashboard "Net sales" counts it.
      const { data: parts, error: partsError } = await supabase
        .from("vendor_orders")
        .select("id, order_id, status, goods_value, subtotal, shipping_cost")
        .gte("created_at", previousPeriodStart.toISOString());
      if (partsError) throw partsError;
      const keptParts = (parts ?? []).filter((vo) => vo.status !== "cancelled" && vo.status !== "returned");
      const keptByOrder = new Map<string, number>();
      keptParts.forEach((vo) => {
        const value = Number(vo.goods_value ?? vo.subtotal ?? 0) + Number(vo.shipping_cost ?? 0);
        keptByOrder.set(vo.order_id, (keptByOrder.get(vo.order_id) ?? 0) + value);
      });
      const keptPartIds = new Set(keptParts.map((vo) => vo.id));
      // Net sale of one order: its kept parts plus the customer's COD charge.
      const netSale = (o: { id: string; order_status: string; cod_charge: number | null }) =>
        o.order_status === "cancelled" ? 0 : (keptByOrder.get(o.id) ?? 0) + Number(o.cod_charge ?? 0);

      // Fetch order items for top products
      const { data: allOrderItems, error: itemsError } = await supabase
        .from("order_items")
        .select("*")
        .gte("created_at", dateFilter.toISOString());

      if (itemsError) throw itemsError;
      // Items of orders that weren't cancelled, from parts still sold.
      const activeIds = new Set((orders ?? []).filter((o) => o.order_status !== "cancelled").map((o) => o.id));
      const orderItems = (allOrderItems ?? []).filter(
        (i) => activeIds.has(i.order_id) && (!i.vendor_order_id || keptPartIds.has(i.vendor_order_id)),
      );

      // Fetch categories
      const { data: categories } = await supabase
        .from("categories")
        .select("id, name");

      // Fetch products for category mapping
      const { data: products } = await supabase
        .from("products")
        .select("id, name, category_id");

      // Net sales: orders that weren't cancelled (Cash on Delivery too, before
      // the cash arrives), less cancelled parts and returned pieces - the same
      // figure as Admin > Dashboard. Average over the same orders.
      const activeOrders = orders?.filter((o) => o.order_status !== "cancelled") || [];
      const totalRevenue = Math.round(activeOrders.reduce((sum, o) => sum + netSale(o), 0) * 100) / 100;
      const totalOrders = orders?.length || 0;
      const averageOrderValue = activeOrders.length > 0 ? totalRevenue / activeOrders.length : 0;

      // Previous period metrics
      const prevActiveOrders = previousOrders?.filter((o) => o.order_status !== "cancelled") || [];
      const prevRevenue = prevActiveOrders.reduce((sum, o) => sum + netSale(o), 0);
      const prevTotalOrders = previousOrders?.length || 0;

      // Growth calculations
      const revenueGrowth = prevRevenue > 0 
        ? ((totalRevenue - prevRevenue) / prevRevenue) * 100 
        : 0;
      const ordersGrowth = prevTotalOrders > 0 
        ? ((totalOrders - prevTotalOrders) / prevTotalOrders) * 100 
        : 0;

      // Sales aggregation, bucketed by day/week/month. The bucket key is
      // always the period's own start date ("yyyy-MM-dd") regardless of
      // grouping - AnalyticsCharts.tsx decides how to label it.
      const bucketStart = (dateStr: string): Date => {
        const d = parseISO(dateStr);
        if (groupBy === "week") return startOfWeek(d);
        if (groupBy === "month") return startOfMonth(d);
        return startOfDay(d);
      };

      const salesByDate: Record<string, DailySales> = {};
      activeOrders.forEach(order => {
        const date = format(bucketStart(order.created_at), "yyyy-MM-dd");
        if (!salesByDate[date]) {
          salesByDate[date] = { date, revenue: 0, orders: 0 };
        }
        salesByDate[date].revenue += netSale(order);
        salesByDate[date].orders += 1;
      });
      const dailySales = Object.values(salesByDate).sort((a, b) => a.date.localeCompare(b.date));

      // Top products
      const productSales: Record<string, ProductSales> = {};
      orderItems?.forEach(item => {
        const key = item.product_id;
        if (!productSales[key]) {
          productSales[key] = {
            productId: item.product_id,
            productName: item.product_title,
            quantity: 0,
            revenue: 0,
          };
        }
        productSales[key].quantity += item.quantity;
        productSales[key].revenue += Number(item.price) * item.quantity;
      });
      const topProducts = Object.values(productSales)
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 10);

      // Category performance
      const categoryMap = new Map(categories?.map(c => [c.id, c.name]) || []);
      const productCategoryMap = new Map(products?.map(p => [p.id, p.category_id]) || []);
      
      const catPerf: Record<string, CategoryPerformance> = {};
      orderItems?.forEach(item => {
        const catId = productCategoryMap.get(item.product_id) || "uncategorized";
        const catName = categoryMap.get(catId) || "Uncategorized";
        if (!catPerf[catId]) {
          catPerf[catId] = {
            categoryId: catId,
            categoryName: catName,
            revenue: 0,
            orders: 0,
          };
        }
        catPerf[catId].revenue += Number(item.price) * item.quantity;
        catPerf[catId].orders += 1;
      });
      const categoryPerformance = Object.values(catPerf).sort((a, b) => b.revenue - a.revenue);

      // Order status counts: the same orders as Total Orders.
      const statusCounts = countByStatus((orders ?? []).map((o) => o.order_status));

      setData({
        totalRevenue,
        totalOrders,
        averageOrderValue,
        dailySales,
        topProducts,
        categoryPerformance,
        statusCounts,
        revenueGrowth,
        ordersGrowth,
      });
    } catch (error) {
      console.error("Error fetching analytics:", error);
    } finally {
      setLoading(false);
    }
  };

  return { data, loading, refetch: fetchAnalytics };
}
