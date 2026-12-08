import { useEffect, useState } from "react";
import { Ruler } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  fetchChart,
  fetchVendorChart,
  hasAnyValue,
  standardValues,
  unitLabel,
  type ChartValues,
  type SizeChartTemplate,
} from "@/lib/sizeCharts";

// Product page "Size guide": the boutique's own size chart for this category
// (else AllBoutiqs' standard numbers, if set), in the category's fixed
// template, then "How to measure": the category's picture (Admin >
// Categories) and how to take each measurement. Hidden when there's nothing
// to show.
export function SizeGuideModal({ categoryId, vendorId }: { categoryId?: string | null; vendorId?: string | null }) {
  const [template, setTemplate] = useState<SizeChartTemplate | null>(null);
  const [values, setValues] = useState<ChartValues | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let live = true;
    setTemplate(null);
    setValues(null);
    if (!categoryId) return;
    (async () => {
      const t = await fetchChart(categoryId);
      if (!live || !t) return;
      const own = vendorId ? await fetchVendorChart(vendorId, categoryId) : null;
      if (!live) return;
      setTemplate(t);
      // The boutique's own numbers for this chart's rows, else the standard ones.
      const ownRows = own ? Object.fromEntries(t.measurements.map((m) => [m.key, own[m.key] ?? {}])) : null;
      setValues(hasAnyValue(ownRows) ? ownRows : hasAnyValue(standardValues(t)) ? standardValues(t) : null);
    })();
    return () => {
      live = false;
    };
  }, [categoryId, vendorId]);

  if (!template || !values) return null;
  const rows = template.measurements.filter((m) => template.sizes.some((s) => String(values[m.key]?.[s] ?? "").trim()));

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="link" className="gap-1 px-0 h-auto text-sm">
          <Ruler className="h-4 w-4" />
          Size guide
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto [&>*]:min-w-0">
        <DialogHeader>
          <DialogTitle>Size guide · {template.name}</DialogTitle>
          <DialogDescription>Garment measurements in {unitLabel(template.unit)}.</DialogDescription>
        </DialogHeader>

        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Measurement</TableHead>
                {template.sizes.map((size) => (
                  <TableHead key={size} className="text-center">
                    {size}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((m) => (
                <TableRow key={m.key}>
                  <TableCell className="font-medium whitespace-nowrap">{m.name}</TableCell>
                  {template.sizes.map((size) => (
                    <TableCell key={size} className="text-center tabular-nums">
                      {String(values[m.key]?.[size] ?? "").trim() || "–"}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        {(template.howToMeasureImageUrl || rows.some((m) => m.hint)) && (
          <div className="mt-2 p-4 bg-muted/50 rounded-lg">
            <h4 className="font-medium mb-2">How to measure</h4>
            {template.howToMeasureImageUrl && (
              <img
                src={template.howToMeasureImageUrl}
                alt={`How to measure · ${template.name}`}
                loading="lazy"
                className="mx-auto mb-3 max-h-[28rem] w-full max-w-md rounded-md bg-white object-contain"
              />
            )}
            <ul className="text-sm text-muted-foreground space-y-1">
              {rows
                .filter((m) => m.hint)
                .map((m) => (
                  <li key={m.key}>
                    <strong className="text-foreground">{m.name}:</strong> {m.hint}
                  </li>
                ))}
            </ul>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
