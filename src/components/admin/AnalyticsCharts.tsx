import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { AnalyticsData, AnalyticsGroupBy } from "@/hooks/useAnalytics";
import { TrendingUp, TrendingDown, IndianRupee, ShoppingCart, Package, Users } from "lucide-react";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, BarChart, Bar, PieChart, Pie, Cell } from "recharts";
import { format, parseISO } from "date-fns";
import { formatINR } from "@/lib/format";
import { vendorOrderStatusLabel } from "@/lib/warehouse";

// The Order Status box: the status as the order pages word it, coloured by
// where the order stands.
const statusLabel = (status: string) => {
  const label = vendorOrderStatusLabel(status, false);
  return label.charAt(0).toUpperCase() + label.slice(1);
};
const statusBadgeClass = (status: string) =>
  status === "pending"
    ? "text-yellow-600 border-yellow-600"
    : status === "delivered"
      ? "text-green-600 border-green-600"
      : ["cancelled", "returned", "qc_failed", "ndr"].includes(status)
        ? "text-red-600 border-red-600"
        : "text-sky-700 border-sky-700";

const COLORS = ["hsl(var(--primary))", "hsl(var(--secondary))", "hsl(var(--accent))", "hsl(var(--muted))"];

export type DateRange = "7d" | "30d" | "90d";

interface AnalyticsChartsProps {
  title: string;
  data: AnalyticsData | null;
  loading: boolean;
  dateRange: DateRange;
  onDateRangeChange: (range: DateRange) => void;
  groupBy: AnalyticsGroupBy;
  onGroupByChange: (groupBy: AnalyticsGroupBy) => void;
  revenueLabel?: string;
}

const groupByLabels: Record<AnalyticsGroupBy, string> = {
  day: "Daily",
  week: "Weekly",
  month: "Monthly",
};

// Shared by the super-admin's store-wide Sales Analytics and each vendor's
// own scoped view - same charts, fed by whichever hook computed the numbers
// (useAnalytics for the whole store, useVendorAnalytics for one vendor).
export function AnalyticsCharts({
  title,
  data,
  loading,
  dateRange,
  onDateRangeChange,
  groupBy,
  onGroupByChange,
  revenueLabel = "Net Sales",
}: AnalyticsChartsProps) {
  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid md:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => (
            <Card key={i}>
              <CardHeader className="pb-2">
                <Skeleton className="h-4 w-24" />
              </CardHeader>
              <CardContent>
                <Skeleton className="h-8 w-32" />
              </CardContent>
            </Card>
          ))}
        </div>
        <Card>
          <CardContent className="pt-6">
            <Skeleton className="h-[300px] w-full" />
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!data) {
    return (
      <Card>
        <CardContent className="pt-6 text-center text-muted-foreground">
          No analytics data available
        </CardContent>
      </Card>
    );
  }

  // Months stay "Oct 2026"; days and weeks use the site's DD-MM.
  const displayDateFormat = groupBy === "month" ? "MMM yyyy" : "dd-MM";
  const chartData = data.dailySales.map((d) => ({
    ...d,
    displayDate:
      groupBy === "week"
        ? `Wk of ${format(parseISO(d.date), displayDateFormat)}`
        : format(parseISO(d.date), displayDateFormat),
  }));

  return (
    <div className="space-y-6">
      {/* Date Range Selector */}
      <div className="flex flex-wrap justify-between items-center gap-3">
        <h2 className="text-2xl font-bold">{title}</h2>
        <div className="flex gap-2">
          <Select value={groupBy} onValueChange={(v) => onGroupByChange(v as AnalyticsGroupBy)}>
            <SelectTrigger className="w-[130px]">
              <SelectValue placeholder="Group by" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="day">Daily</SelectItem>
              <SelectItem value="week">Weekly</SelectItem>
              <SelectItem value="month">Monthly</SelectItem>
            </SelectContent>
          </Select>
          <Select value={dateRange} onValueChange={(v) => onDateRangeChange(v as DateRange)}>
            <SelectTrigger className="w-[160px]">
              <SelectValue placeholder="Select period" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="7d">Last 7 days</SelectItem>
              <SelectItem value="30d">Last 30 days</SelectItem>
              <SelectItem value="90d">Last 90 days</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid md:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {revenueLabel}
            </CardTitle>
            <IndianRupee className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatINR(data.totalRevenue)}</div>
            <div className="flex items-center text-xs mt-1">
              {data.revenueGrowth >= 0 ? (
                <TrendingUp className="h-3 w-3 text-green-500 mr-1" />
              ) : (
                <TrendingDown className="h-3 w-3 text-red-500 mr-1" />
              )}
              <span className={data.revenueGrowth >= 0 ? "text-green-500" : "text-red-500"}>
                {Math.abs(data.revenueGrowth).toFixed(1)}%
              </span>
              <span className="text-muted-foreground ml-1">vs previous period</span>
            </div>
            <p className="text-xs text-muted-foreground mt-1">Cancelled orders and returned pieces not counted</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Total Orders
            </CardTitle>
            <ShoppingCart className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{data.totalOrders}</div>
            <div className="flex items-center text-xs mt-1">
              {data.ordersGrowth >= 0 ? (
                <TrendingUp className="h-3 w-3 text-green-500 mr-1" />
              ) : (
                <TrendingDown className="h-3 w-3 text-red-500 mr-1" />
              )}
              <span className={data.ordersGrowth >= 0 ? "text-green-500" : "text-red-500"}>
                {Math.abs(data.ordersGrowth).toFixed(1)}%
              </span>
              <span className="text-muted-foreground ml-1">vs previous period</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Avg Order Value
            </CardTitle>
            <Package className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatINR(data.averageOrderValue)}</div>
            <p className="text-xs text-muted-foreground mt-1">
              Per order, cancelled ones not counted
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Order Status
            </CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {/* Every status the orders are in, so the counts add up to Total Orders. */}
            <div className="flex gap-2 flex-wrap">
              {data.statusCounts.length === 0 ? (
                <span className="text-sm text-muted-foreground">No orders</span>
              ) : (
                data.statusCounts.map(({ status, count }) => (
                  <Badge key={status} variant="outline" className={statusBadgeClass(status)}>
                    {count} {statusLabel(status)}
                  </Badge>
                ))
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Revenue Chart */}
      <Card>
        <CardHeader>
          <CardTitle>Revenue Trend</CardTitle>
          <CardDescription>{groupByLabels[groupBy]} revenue over the selected period</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="h-[300px]">
            {chartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                  <XAxis
                    dataKey="displayDate"
                    className="text-xs"
                    tick={{ fill: "hsl(var(--muted-foreground))" }}
                  />
                  <YAxis
                    className="text-xs"
                    tick={{ fill: "hsl(var(--muted-foreground))" }}
                    tickFormatter={(value) => `${formatINR(value)}`}
                  />
                  <Tooltip
                    formatter={(value: number) => [`${formatINR(value)}`, "Revenue"]}
                    contentStyle={{
                      backgroundColor: "hsl(var(--background))",
                      border: "1px solid hsl(var(--border))",
                      borderRadius: "8px",
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="revenue"
                    stroke="hsl(var(--primary))"
                    strokeWidth={2}
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-muted-foreground">
                No sales data for this period
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Top Products & Category Performance */}
      <div className="grid md:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Top Selling Products</CardTitle>
            <CardDescription>By revenue</CardDescription>
          </CardHeader>
          <CardContent>
            {data.topProducts.length > 0 ? (
              <div className="h-[300px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.topProducts.slice(0, 5)} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                    <XAxis
                      type="number"
                      tick={{ fill: "hsl(var(--muted-foreground))" }}
                      tickFormatter={(value) => `${formatINR(value)}`}
                    />
                    <YAxis
                      dataKey="productName"
                      type="category"
                      width={100}
                      tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 12 }}
                    />
                    <Tooltip
                      formatter={(value: number) => [`${formatINR(value)}`, "Revenue"]}
                      contentStyle={{
                        backgroundColor: "hsl(var(--background))",
                        border: "1px solid hsl(var(--border))",
                        borderRadius: "8px",
                      }}
                    />
                    <Bar dataKey="revenue" fill="hsl(var(--primary))" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-[300px] flex items-center justify-center text-muted-foreground">
                No product sales data
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Category Performance</CardTitle>
            <CardDescription>Revenue by category</CardDescription>
          </CardHeader>
          <CardContent>
            {data.categoryPerformance.length > 0 ? (
              <div className="h-[300px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.categoryPerformance}
                      dataKey="revenue"
                      nameKey="categoryName"
                      cx="50%"
                      cy="50%"
                      outerRadius={100}
                      label={({ categoryName, percent }) =>
                        `${categoryName} (${(percent * 100).toFixed(0)}%)`
                      }
                    >
                      {data.categoryPerformance.map((_, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value: number) => [`${formatINR(value)}`, "Revenue"]}
                      contentStyle={{
                        backgroundColor: "hsl(var(--background))",
                        border: "1px solid hsl(var(--border))",
                        borderRadius: "8px",
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-[300px] flex items-center justify-center text-muted-foreground">
                No category data
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
