import { Fragment, useMemo, useState } from "react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useLowStockAlerts, StockAlertRow, StockMovementRecord } from "@/hooks/useLowStockAlerts";
import {
  AlertTriangle,
  Boxes,
  ChevronDown,
  ChevronRight,
  Edit2,
  History,
  Layers,
  Package,
  PackageX,
  RefreshCw,
  Search,
} from "lucide-react";
import { VendorFilterSelect } from "./VendorFilterSelect";
import { usePagination } from "@/hooks/usePagination";
import { PaginationBar } from "@/components/PaginationBar";
import { formatDateTime } from "@/lib/dates";
import { sortSizes } from "@/components/storefront/listing/useListing";
import { cn } from "@/lib/utils";
import { RecordDateCells, RecordDateHeads } from "@/components/RecordDates";

interface InventoryAlertsProps {
  vendorId?: string;
}

const rowKey = (r: Pick<StockAlertRow, "productId" | "variantId">) => `${r.productId}:${r.variantId ?? ""}`;

type StockState = "out" | "low" | "ok";
const stateOf = (r: StockAlertRow): StockState => (r.stock <= 0 ? "out" : r.stock <= r.threshold ? "low" : "ok");

// What the list shows (client, 2 Dec 2026: "All" too, and any of them can be
// picked - before, the page only listed the alert sizes, Out of Stock first).
type InventoryFilter = "all" | "out" | "low" | "alerts";
const matches = (filter: InventoryFilter, r: StockAlertRow) => {
  const s = stateOf(r);
  return filter === "all" || (filter === "alerts" ? s !== "ok" : s === filter);
};

const FILTER_TEXT: Record<InventoryFilter, { title: string; description: string; empty: string }> = {
  all: {
    title: "All products",
    description: "Every product with its stock. Open a product to see and update each size.",
    empty: "No products with stock to show yet.",
  },
  out: {
    title: "Out of stock",
    description: "Sizes with no stock left - customers can't buy them (unless the product is made to order when sold out).",
    empty: "Nothing is out of stock.",
  },
  low: {
    title: "Low stock",
    description: "Sizes with stock at or below the product's low-stock alert.",
    empty: "Nothing is running low.",
  },
  alerts: {
    title: "All alerts",
    description: "Sizes that are out of stock or running low.",
    empty: "No alerts - every size has enough stock.",
  },
};

// One product and its sizes, for the tree (a product without sizes is one
// row with its own stock).
interface ProductGroup {
  productId: string;
  productName: string;
  images: string[];
  threshold: number;
  hasVariants: boolean;
  // Every size (or the product itself).
  rows: StockAlertRow[];
  // The sizes the chosen filter shows.
  shown: StockAlertRow[];
  totalStock: number;
  outCount: number;
  lowCount: number;
}

const sizeOf = (r: StockAlertRow) => (r.variantName ?? "").split("/")[0].trim();

function sortBySize(rows: StockAlertRow[]): StockAlertRow[] {
  const order = sortSizes([...new Set(rows.map(sizeOf))]);
  return [...rows].sort(
    (a, b) => order.indexOf(sizeOf(a)) - order.indexOf(sizeOf(b)) || (a.variantName ?? "").localeCompare(b.variantName ?? ""),
  );
}

function stockBadge(r: StockAlertRow) {
  const s = stateOf(r);
  return (
    <Badge
      variant="outline"
      className={cn(
        "min-w-8 justify-center tabular-nums",
        s === "out" && "border-destructive bg-destructive text-destructive-foreground",
        s === "low" && "border-amber-300 bg-amber-100 text-amber-900",
        s === "ok" && "border-green-200 bg-green-50 text-green-800",
      )}
    >
      {r.stock}
    </Badge>
  );
}

export function InventoryAlerts({ vendorId }: InventoryAlertsProps) {
  // A fixed vendorId prop means this is rendered from the vendor's own
  // dashboard - no filter shown, no override possible. With no prop (the
  // admin view), manage an internal filter so the super admin can isolate
  // one vendor's alerts.
  const [internalVendorFilter, setInternalVendorFilter] = useState<string | null>(null);
  const effectiveVendorId = vendorId ?? internalVendorFilter ?? undefined;

  const { rows, loading, setStockTo, bulkAdjust, updateThreshold, fetchHistory, refetch } =
    useLowStockAlerts(effectiveVendorId);

  const [filter, setFilter] = useState<InventoryFilter>("all");
  const [search, setSearch] = useState("");
  // Products opened or closed by hand; the filter decides the rest (All:
  // closed, the alert filters: open, so the sizes to fix show at once).
  const [toggled, setToggled] = useState<Set<string>>(new Set());

  const [editingRow, setEditingRow] = useState<StockAlertRow | null>(null);
  const [newStock, setNewStock] = useState("");
  const [newThreshold, setNewThreshold] = useState("");
  const [reason, setReason] = useState("");
  const [isUpdating, setIsUpdating] = useState(false);

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkDelta, setBulkDelta] = useState("");
  const [bulkReason, setBulkReason] = useState("");
  const [bulkOpen, setBulkOpen] = useState(false);

  const [historyRow, setHistoryRow] = useState<StockAlertRow | null>(null);
  const [history, setHistory] = useState<StockMovementRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  // Every product with its sizes, most urgent first (sizes out of stock,
  // then low), then by name.
  const allGroups = useMemo(() => {
    const byProduct = new Map<string, StockAlertRow[]>();
    for (const r of rows) {
      const list = byProduct.get(r.productId) ?? [];
      list.push(r);
      byProduct.set(r.productId, list);
    }
    const groups: Omit<ProductGroup, "shown">[] = [];
    for (const [productId, list] of byProduct) {
      const first = list[0];
      const hasVariants = list.some((r) => r.variantId);
      groups.push({
        productId,
        productName: first.productName,
        images: first.images,
        threshold: first.threshold,
        hasVariants,
        rows: hasVariants ? sortBySize(list) : list,
        totalStock: list.reduce((s, r) => s + Math.max(0, r.stock), 0),
        outCount: list.filter((r) => stateOf(r) === "out").length,
        lowCount: list.filter((r) => stateOf(r) === "low").length,
      });
    }
    return groups.sort(
      (a, b) => b.outCount - a.outCount || b.lowCount - a.lowCount || a.productName.localeCompare(b.productName),
    );
  }, [rows]);

  const counts = useMemo(() => {
    const productsWith = (f: InventoryFilter) => allGroups.filter((g) => g.rows.some((r) => matches(f, r))).length;
    const sizesWith = (f: InventoryFilter) => rows.filter((r) => matches(f, r)).length;
    return {
      all: { products: allGroups.length, sizes: rows.length },
      out: { products: productsWith("out"), sizes: sizesWith("out") },
      low: { products: productsWith("low"), sizes: sizesWith("low") },
      alerts: { products: productsWith("alerts"), sizes: sizesWith("alerts") },
    };
  }, [allGroups, rows]);

  const groups: ProductGroup[] = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allGroups
      .map((g) => {
        const nameHit = !q || g.productName.toLowerCase().includes(q);
        const shown = g.rows.filter(
          (r) =>
            matches(filter, r) &&
            (nameHit || (r.sku ?? "").toLowerCase().includes(q) || (r.variantName ?? "").toLowerCase().includes(q)),
        );
        return { ...g, shown };
      })
      .filter((g) => g.shown.length > 0);
  }, [allGroups, filter, search]);

  const pagination = usePagination(groups, 10);
  const openByDefault = filter !== "all";
  const isOpen = (productId: string) => openByDefault !== toggled.has(productId);
  const toggleOpen = (productId: string) =>
    setToggled((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  const setAllOpen = (open: boolean) =>
    setToggled(open === openByDefault ? new Set() : new Set(groups.filter((g) => g.hasVariants).map((g) => g.productId)));

  const chooseFilter = (f: InventoryFilter) => {
    setFilter(f);
    setToggled(new Set());
    pagination.setPage(1);
  };

  const openEdit = (row: StockAlertRow) => {
    setEditingRow(row);
    setNewStock(String(row.stock));
    setNewThreshold(String(row.threshold));
    setReason("");
  };

  const handleUpdateStock = async () => {
    if (!editingRow || newStock === "" || !reason.trim()) return;
    const quantity = Number(newStock);
    if (!Number.isInteger(quantity) || quantity < 0) {
      toast.error("Stock: enter a whole number, 0 or more");
      return;
    }
    setIsUpdating(true);
    const ok = await setStockTo(editingRow, quantity, reason.trim());
    setIsUpdating(false);
    if (ok) {
      toast.success("Stock updated");
      setEditingRow(null);
    }
  };

  const handleUpdateThreshold = async () => {
    if (!editingRow || newThreshold === "") return;
    const at = Number(newThreshold);
    if (!Number.isInteger(at) || at < 1) {
      toast.error("Low-stock alert: enter a whole number, 1 or more");
      return;
    }
    setIsUpdating(true);
    await updateThreshold(editingRow, at);
    setIsUpdating(false);
    setEditingRow(null);
  };

  const toggleSelected = (keys: string[], on: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      keys.forEach((k) => (on ? next.add(k) : next.delete(k)));
      return next;
    });
  };

  const selectedRows = rows.filter((r) => selected.has(rowKey(r)));

  const handleBulkApply = async () => {
    if (!bulkDelta || !bulkReason.trim() || selectedRows.length === 0) return;
    setIsUpdating(true);
    await bulkAdjust(selectedRows, parseInt(bulkDelta, 10), bulkReason.trim());
    setIsUpdating(false);
    setSelected(new Set());
    setBulkDelta("");
    setBulkReason("");
    setBulkOpen(false);
  };

  const openHistory = async (row: StockAlertRow) => {
    setHistoryRow(row);
    setHistoryLoading(true);
    const records = await fetchHistory(row.productId, row.variantId);
    setHistory(records);
    setHistoryLoading(false);
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const rowActions = (row: StockAlertRow) => (
    <div className="flex justify-end gap-1">
      <Button variant="outline" size="sm" onClick={() => openHistory(row)} title="Stock history" aria-label="Stock history">
        <History className="h-4 w-4" />
      </Button>
      <Button variant="outline" size="sm" onClick={() => openEdit(row)}>
        <Edit2 className="mr-1 h-4 w-4" />
        Update
      </Button>
    </div>
  );

  const filterCards: {
    key: InventoryFilter;
    label: string;
    icon: typeof Package;
    tone: string;
    activeTone: string;
  }[] = [
    { key: "all", label: "All", icon: Boxes, tone: "text-foreground", activeTone: "border-primary ring-2 ring-primary/30" },
    { key: "out", label: "Out of Stock", icon: PackageX, tone: "text-destructive", activeTone: "border-destructive ring-2 ring-destructive/30" },
    { key: "low", label: "Low Stock", icon: AlertTriangle, tone: "text-amber-700", activeTone: "border-amber-400 ring-2 ring-amber-400/40" },
    { key: "alerts", label: "Total Alerts", icon: Package, tone: "text-foreground", activeTone: "border-primary ring-2 ring-primary/30" },
  ];

  const text = FILTER_TEXT[filter];
  const allOpen = groups.filter((g) => g.hasVariants).every((g) => isOpen(g.productId));

  return (
    <div className="space-y-6">
      {!vendorId && (
        <div className="flex items-center justify-end">
          <VendorFilterSelect value={internalVendorFilter} onChange={setInternalVendorFilter} />
        </div>
      )}

      {/* The cards pick what the list shows. */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4" role="tablist" aria-label="Show">
        {filterCards.map(({ key, label, icon: Icon, tone, activeTone }) => {
          const c = counts[key];
          const active = filter === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => chooseFilter(key)}
              className={cn(
                "rounded-lg border bg-card p-4 text-left shadow-sm transition-colors hover:border-foreground/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                active && activeTone,
              )}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">{label}</span>
                <Icon className={cn("h-4 w-4", tone)} />
              </div>
              <div className={cn("mt-2 text-2xl font-bold", key !== "all" && c.products > 0 ? tone : "")}>{c.products}</div>
              <p className="text-xs text-muted-foreground">
                {c.products === 1 ? "product" : "products"} · {c.sizes} {c.sizes === 1 ? "size" : "sizes"}
              </p>
            </button>
          );
        })}
      </div>

      {selected.size > 0 && (
        <Card className="border-primary">
          <CardContent className="pt-6 flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-2 text-sm font-medium">
              <Layers className="h-4 w-4 text-primary" />
              {selected.size} size(s) selected
            </div>
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
                Clear
              </Button>
              <Dialog open={bulkOpen} onOpenChange={setBulkOpen}>
                <DialogTrigger asChild>
                  <Button size="sm">Bulk update</Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Bulk update {selected.size} size(s)</DialogTitle>
                    <DialogDescription>
                      Applies the same change to every selected size, each logged individually in stock history.
                    </DialogDescription>
                  </DialogHeader>
                  <div className="space-y-4 py-4">
                    <div className="space-y-2">
                      <Label>Change in quantity</Label>
                      <Input
                        type="number"
                        placeholder="e.g. 20 to add stock, -5 to remove"
                        value={bulkDelta}
                        onChange={(e) => setBulkDelta(e.target.value)}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Reason *</Label>
                      <Textarea
                        placeholder="e.g. New shipment received"
                        value={bulkReason}
                        onChange={(e) => setBulkReason(e.target.value)}
                        rows={2}
                      />
                    </div>
                  </div>
                  <DialogFooter>
                    <Button onClick={handleBulkApply} disabled={isUpdating || !bulkDelta || !bulkReason.trim()}>
                      Apply to {selected.size} size(s)
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            </div>
          </CardContent>
        </Card>
      )}

      <Card className={cn(filter === "out" && "border-destructive/50", filter === "low" && "border-amber-300")}>
        <CardHeader className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle
                className={cn(
                  "flex items-center gap-2",
                  filter === "out" && "text-destructive",
                  filter === "low" && "text-amber-700",
                )}
              >
                {text.title}
              </CardTitle>
              <CardDescription>{text.description}</CardDescription>
            </div>
            <Button variant="ghost" size="sm" onClick={refetch}>
              <RefreshCw className="mr-1 h-3.5 w-3.5" />
              Refresh
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
              <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  pagination.setPage(1);
                }}
                placeholder="Search product, size or SKU"
                className="h-9 pl-8"
              />
            </div>
            {groups.some((g) => g.hasVariants) && (
              <Button variant="outline" size="sm" onClick={() => setAllOpen(!allOpen)}>
                {allOpen ? "Collapse all" : "Expand all"}
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {groups.length === 0 ? (
            <div className="py-10 text-center text-muted-foreground">
              <Package className="mx-auto mb-3 h-10 w-10 opacity-50" />
              <p className="font-medium">{search.trim() ? "No product matches your search." : text.empty}</p>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-10" />
                      <TableHead className="w-12">#</TableHead>
                      <TableHead>Product / size</TableHead>
                      <TableHead>SKU</TableHead>
                      <TableHead className="text-center">Stock</TableHead>
                      <TableHead className="text-center">Alert at</TableHead>
                      <RecordDateHeads />
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pagination.paginatedItems.map((g, idx) => {
                      const open = g.hasVariants && isOpen(g.productId);
                      const keys = g.shown.map(rowKey);
                      const picked = keys.filter((k) => selected.has(k)).length;
                      const only = !g.hasVariants ? g.rows[0] : null;
                      return (
                        <Fragment key={g.productId}>
                          {/* The product */}
                          <TableRow
                            className={cn(g.hasVariants && "cursor-pointer", open && "bg-muted/40")}
                            onClick={g.hasVariants ? () => toggleOpen(g.productId) : undefined}
                          >
                            <TableCell onClick={(e) => e.stopPropagation()}>
                              <Checkbox
                                checked={picked === 0 ? false : picked === keys.length ? true : "indeterminate"}
                                onCheckedChange={(v) => toggleSelected(keys, v === true)}
                                aria-label={`Select ${g.productName}`}
                              />
                            </TableCell>
                            <TableCell className="text-sm text-muted-foreground">
                              {(pagination.page - 1) * pagination.pageSize + idx + 1}
                            </TableCell>
                            <TableCell className="font-medium">
                              <div className="flex items-center gap-2">
                                {g.hasVariants ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      toggleOpen(g.productId);
                                    }}
                                    className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                                    aria-expanded={open}
                                    aria-label={`${open ? "Hide" : "Show"} sizes of ${g.productName}`}
                                  >
                                    {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                                  </button>
                                ) : (
                                  <span className="w-5" />
                                )}
                                {g.images[0] ? (
                                  <img src={g.images[0]} alt="" className="h-10 w-10 rounded object-cover" />
                                ) : (
                                  <div className="flex h-10 w-10 items-center justify-center rounded bg-muted">
                                    <Package className="h-4 w-4 text-muted-foreground" />
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <div className="truncate">{g.productName}</div>
                                  <div className="flex flex-wrap gap-x-2 text-xs font-normal text-muted-foreground">
                                    {g.hasVariants && (
                                      <span>
                                        {g.rows.length} {g.rows.length === 1 ? "size" : "sizes"}
                                      </span>
                                    )}
                                    {g.outCount > 0 && (
                                      <span className="text-destructive">
                                        {g.hasVariants ? `${g.outCount} out of stock` : "Out of stock"}
                                      </span>
                                    )}
                                    {g.lowCount > 0 && <span className="text-amber-700">{g.hasVariants ? `${g.lowCount} low` : "Low"}</span>}
                                    {filter !== "all" && g.hasVariants && g.shown.length < g.rows.length && (
                                      <span>· showing {g.shown.length}</span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </TableCell>
                            <TableCell className="text-muted-foreground">{only ? only.sku || "-" : ""}</TableCell>
                            <TableCell className="text-center">
                              {only ? (
                                stockBadge(only)
                              ) : (
                                <span className="text-sm font-medium tabular-nums" title="All sizes together">
                                  {g.totalStock}
                                </span>
                              )}
                            </TableCell>
                            <TableCell className="text-center">{g.threshold}</TableCell>
                            <RecordDateCells
                              created={(only ?? g.rows[0])?.productCreatedAt}
                              updated={(only ?? g.rows[0])?.productUpdatedAt}
                            />
                            <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                              {only ? (
                                rowActions(only)
                              ) : (
                                <Button variant="ghost" size="sm" onClick={() => toggleOpen(g.productId)}>
                                  {open ? "Hide sizes" : "Show sizes"}
                                </Button>
                              )}
                            </TableCell>
                          </TableRow>

                          {/* Its sizes, as branches of the product */}
                          {open &&
                            g.shown.map((row, i) => (
                              <TableRow key={rowKey(row)} className="bg-muted/20 hover:bg-muted/40">
                                <TableCell>
                                  <Checkbox
                                    checked={selected.has(rowKey(row))}
                                    onCheckedChange={(v) => toggleSelected([rowKey(row)], v === true)}
                                    aria-label={`Select ${g.productName} ${row.variantName ?? ""}`}
                                  />
                                </TableCell>
                                <TableCell />
                                <TableCell>
                                  <div className="flex items-center pl-3">
                                    {/* Tree branch: └ for the last size, ├ for the others */}
                                    <span
                                      aria-hidden
                                      className={cn(
                                        "relative mr-3 h-10 w-4 shrink-0 border-l border-border",
                                        i === g.shown.length - 1 && "h-5 self-start",
                                      )}
                                    >
                                      <span className="absolute left-0 top-5 w-4 border-t border-border" />
                                    </span>
                                    <span className="text-sm">{row.variantName || "Default"}</span>
                                    {stateOf(row) !== "ok" && (
                                      <span
                                        className={cn(
                                          "ml-2 text-[11px] font-medium",
                                          stateOf(row) === "out" ? "text-destructive" : "text-amber-700",
                                        )}
                                      >
                                        {stateOf(row) === "out" ? "Out of stock" : "Low"}
                                      </span>
                                    )}
                                  </div>
                                </TableCell>
                                <TableCell className="text-sm text-muted-foreground">{row.sku || "-"}</TableCell>
                                <TableCell className="text-center">{stockBadge(row)}</TableCell>
                                <TableCell className="text-center text-sm text-muted-foreground">{row.threshold}</TableCell>
                                <RecordDateCells created={row.createdAt} updated={row.updatedAt} />
                                <TableCell className="text-right">{rowActions(row)}</TableCell>
                              </TableRow>
                            ))}
                        </Fragment>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
              <PaginationBar
                page={pagination.page}
                totalPages={pagination.totalPages}
                onPageChange={pagination.setPage}
                totalItems={pagination.totalItems}
                pageSize={pagination.pageSize}
              />
            </>
          )}
        </CardContent>
      </Card>

      {/* Update one size (or a product without sizes) */}
      <Dialog open={!!editingRow} onOpenChange={(o) => !o && setEditingRow(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Update Stock - {editingRow?.productName}
              {editingRow?.variantName ? ` (${editingRow.variantName})` : ""}
            </DialogTitle>
            <DialogDescription>Every change here is recorded in the stock history with the reason you give.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Stock Quantity</Label>
              <Input type="number" min="0" value={newStock} onChange={(e) => setNewStock(e.target.value)} />
              {editingRow && <p className="text-xs text-muted-foreground">Now: {editingRow.stock}</p>}
            </div>
            <div className="space-y-2">
              <Label>Reason *</Label>
              <Textarea
                placeholder="e.g. Restocked from supplier, damaged units removed..."
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={2}
              />
            </div>
            <div className="space-y-2 pt-2 border-t">
              <Label>Low-stock alert at</Label>
              <div className="flex gap-2">
                <Input type="number" min="1" value={newThreshold} onChange={(e) => setNewThreshold(e.target.value)} />
                <Button variant="outline" onClick={handleUpdateThreshold} disabled={isUpdating}>
                  Save
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Pieces left. For every size of this product - also set on the product form.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button onClick={handleUpdateStock} disabled={isUpdating || newStock === "" || !reason.trim()}>
              Update Stock
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!historyRow} onOpenChange={(o) => !o && setHistoryRow(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              Stock History - {historyRow?.productName}{historyRow?.variantName ? ` (${historyRow.variantName})` : ""}
            </DialogTitle>
          </DialogHeader>
          {historyLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : history.length === 0 ? (
            <p className="text-sm text-muted-foreground py-6 text-center">No recorded changes yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-12">#</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead className="text-center">Change</TableHead>
                    <TableHead className="text-center">Resulting</TableHead>
                    <TableHead>Reason</TableHead>
                    <RecordDateHeads />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {history.map((m, idx) => (
                    <TableRow key={m.id}>
                      <TableCell className="text-xs text-muted-foreground">{idx + 1}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {formatDateTime(new Date(m.createdAt))}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="capitalize">{m.movementType.replace("_", " ")}</Badge>
                      </TableCell>
                      <TableCell className={`text-center font-medium ${m.changeQuantity < 0 ? "text-destructive" : "text-green-600"}`}>
                        {m.changeQuantity > 0 ? `+${m.changeQuantity}` : m.changeQuantity}
                      </TableCell>
                      <TableCell className="text-center">{m.resultingQuantity}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{m.reason || "-"}</TableCell>
                      <RecordDateCells created={m.createdAt} updated={m.updatedAt} />
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
