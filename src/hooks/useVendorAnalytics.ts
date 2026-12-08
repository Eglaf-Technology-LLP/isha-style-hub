import { useState, useEffect, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { subDays, startOfDay, startOfWeek, startOfMonth, format, parseISO } from "date-fns";
import {
  AnalyticsData,
  AnalyticsGroupBy,
  DailySales,
  ProductSales,
  CategoryPerformance,
} from "@/hooks/useAnalytics";

// Same shape and computation as useAnalytics, scoped to one vendor's own
// vendor_orders/order_items instead of the whole store's orders - "revenue"
// here is this vendor's gross sales (subtotal + shipping), not the platform's.
export function useVendorAnalytics(
  vendorId: string | undefined,
  dateRange: "7d" | "30d" | "90d" = "30d",
  groupBy: AnalyticsGroupBy = "day",
) {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);

  const dateFilter = useMemo(() => {
    const now = new Date();
    const days = dateRange === "7d" ? 7 : dateRange === "30d" ? 30 : 90;
    return subDays(now, days);
  }, [dateRange]);

  const previousPeriodStart = useMemo(() => {
    const days = dateRange === "7d" ? 7 : dateRange === "30d" ? 30 : 90;
    return subDays(dateFilter, days);
  }, [dateFilter, dateRange]);

  useEffect(() => {
    if (vendorId) fetchAnalytics();
  }, [dateRange, groupBy, vendorId]);

  const fetchAnalytics = async () => {
    if (!vendorId) return;
    setLoading(true);
    try {
      const { data: vendorOrders, error: voError } = await supabase
        .from("vendor_orders")
        .select("id, subtotal, goods_value, shipping_cost, shipping_to_boutique, status, created_at, order:orders(payment_status, payment_method)")
        .eq("vendor_id", vendorId)
        .gte("created_at", dateFilter.toISOString());
      if (voError) throw voError;

      const { data: prevVendorOrders, error: prevError } = await supabase
        .from("vendor_orders")
        .select("id, subtotal, goods_value, shipping_cost, shipping_to_boutique, status, order:orders(payment_status, payment_method)")
        .eq("vendor_id", vendorId)
        .gte("created_at", previousPeriodStart.toISOString())
        .lt("created_at", dateFilter.toISOString());
      if (prevError) throw prevError;

      const { data: orderItems, error: itemsError } = await supabase
        .from("order_items")
        .select("*")
        .eq("vendor_id", vendorId)
        .gte("created_at", dateFilter.toISOString());
      if (itemsError) throw itemsError;

      const { data: categories } = await supabase.from("categories").select("id, name");
      const { data: products } = await supabase
        .from("products")
        .select("id, name, category_id")
        .eq("vendor_id", vendorId);

      const orderOf = (order: unknown) => {
        const o = Array.isArray(order) ? order[0] : order;
        return (o as { payment_status?: string; payment_method?: string } | null) ?? null;
      };
      // A real order: Cash on Delivery, or paid online / from the wallet
      // (an online checkout never paid isn't one).
      const placed = (vo: { order: unknown }) => {
        const o = orderOf(vo.order);
        return o?.payment_method === "cod" || ["paid", "partially_refunded", "refunded"].includes(o?.payment_status ?? "");
      };
      // Sold: placed and not cancelled or sent back. Sales are worked out as
      // the Earnings Breakdown's Gross Sales (returned pieces out, the
      // delivery charge only when it goes to the boutique), so both agree.
      const sold = (vo: { status: string; order: unknown }) =>
        placed(vo) && vo.status !== "cancelled" && vo.status !== "returned";
      const orderRevenue = (vo: {
        subtotal: number;
        goods_value: number | null;
        shipping_cost: number;
        shipping_to_boutique: boolean | null;
      }) => Number(vo.goods_value ?? vo.subtotal ?? 0) + (vo.shipping_to_boutique ? Number(vo.shipping_cost || 0) : 0);

      const placedOrders = (vendorOrders || []).filter(placed);
      const paidOrders = placedOrders.filter(sold);
      const totalRevenue = Math.round(paidOrders.reduce((sum, vo) => sum + orderRevenue(vo), 0) * 100) / 100;
      const totalOrders = placedOrders.length;
      const averageOrderValue = paidOrders.length > 0 ? totalRevenue / paidOrders.length : 0;

      const prevPlaced = (prevVendorOrders || []).filter(placed);
      const prevRevenue = prevPlaced.filter(sold).reduce((sum, vo) => sum + orderRevenue(vo), 0);
      const prevTotalOrders = prevPlaced.length;

      const revenueGrowth = prevRevenue > 0 ? ((totalRevenue - prevRevenue) / prevRevenue) * 100 : 0;
      const ordersGrowth =
        prevTotalOrders > 0 ? ((totalOrders - prevTotalOrders) / prevTotalOrders) * 100 : 0;

      const bucketStart = (dateStr: string): Date => {
        const d = parseISO(dateStr);
        if (groupBy === "week") return startOfWeek(d);
        if (groupBy === "month") return startOfMonth(d);
        return startOfDay(d);
      };

      const salesByDate: Record<string, DailySales> = {};
      paidOrders.forEach((vo) => {
        const date = format(bucketStart(vo.created_at), "yyyy-MM-dd");
        if (!salesByDate[date]) salesByDate[date] = { date, revenue: 0, orders: 0 };
        salesByDate[date].revenue += orderRevenue(vo);
        salesByDate[date].orders += 1;
      });
      const dailySales = Object.values(salesByDate).sort((a, b) => a.date.localeCompare(b.date));

      // Items of parts still sold only.
      const soldIds = new Set(paidOrders.map((vo) => vo.id));
      const soldItems = (orderItems ?? []).filter((item) => !!item.vendor_order_id && soldIds.has(item.vendor_order_id));

      const productSales: Record<string, ProductSales> = {};
      soldItems.forEach((item) => {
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

      const categoryMap = new Map(categories?.map((c) => [c.id, c.name]) || []);
      const productCategoryMap = new Map(products?.map((p) => [p.id, p.category_id]) || []);

      const catPerf: Record<string, CategoryPerformance> = {};
      soldItems.forEach((item) => {
        const catId = productCategoryMap.get(item.product_id) || "uncategorized";
        const catName = categoryMap.get(catId) || "Uncategorized";
        if (!catPerf[catId]) {
          catPerf[catId] = { categoryId: catId, categoryName: catName, revenue: 0, orders: 0 };
        }
        catPerf[catId].revenue += Number(item.price) * item.quantity;
        catPerf[catId].orders += 1;
      });
      const categoryPerformance = Object.values(catPerf).sort((a, b) => b.revenue - a.revenue);

      const pendingOrders = placedOrders.filter((vo) => vo.status === "pending").length;
      const completedOrders = placedOrders.filter((vo) => vo.status === "delivered").length;
      const cancelledOrders = placedOrders.filter((vo) => vo.status === "cancelled").length;

      setData({
        totalRevenue,
        totalOrders,
        averageOrderValue,
        dailySales,
        topProducts,
        categoryPerformance,
        pendingOrders,
        completedOrders,
        cancelledOrders,
        revenueGrowth,
        ordersGrowth,
      });
    } catch (error) {
      console.error("Error fetching vendor analytics:", error);
    } finally {
      setLoading(false);
    }
  };

  return { data, loading, refetch: fetchAnalytics };
}
