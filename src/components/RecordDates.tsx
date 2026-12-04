import { TableCell, TableHead } from "@/components/ui/table";
import { formatDate, formatTime } from "@/lib/dates";
import { CREATED_LABEL, UPDATED_LABEL, lastUpdated } from "@/lib/recordDates";
import { cn } from "@/lib/utils";

type Stamp = string | null | undefined;

// The date on one line, the time under it - keeps the two columns narrow.
export function RecordStamp({ value }: { value: Stamp }) {
  if (!value) return <span className="text-muted-foreground">-</span>;
  return (
    <span className="block whitespace-nowrap text-xs leading-tight">
      {formatDate(value)}
      <span className="block text-muted-foreground">{formatTime(value)}</span>
    </span>
  );
}

// <TableHeader> part: "Created" and "Last updated" (user, 4 Dec 2026).
export function RecordDateHeads({ className }: { className?: string }) {
  return (
    <>
      <TableHead className={cn("whitespace-nowrap", className)}>{CREATED_LABEL}</TableHead>
      <TableHead className={cn("whitespace-nowrap", className)}>{UPDATED_LABEL}</TableHead>
    </>
  );
}

// <TableRow> part, same order as RecordDateHeads.
export function RecordDateCells({ created, updated, className }: { created: Stamp; updated: Stamp; className?: string }) {
  return (
    <>
      <TableCell className={className}>
        <RecordStamp value={created} />
      </TableCell>
      <TableCell className={className}>
        <RecordStamp value={lastUpdated(created, updated)} />
      </TableCell>
    </>
  );
}
