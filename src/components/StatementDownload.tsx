import { useEffect, useMemo, useState } from "react";
import { addDays, format, parseISO } from "date-fns";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Link } from "react-router-dom";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Download, FileSpreadsheet, FileText, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { buildWorkbookSheets } from "@/lib/excelImportExport";
import { printElement } from "@/lib/printElement";
import {
  QUARTER_MONTHS,
  applyFilters,
  fiscalQuarterOf,
  fiscalYearOf,
  monthlyGstRows,
  orderRows,
  ORDER_FILTERS,
  PAYMENT_FILTERS,
  PAYOUT_FILTERS,
  payoutDayChoices,
  payoutDayOnOrBefore,
  payoutWeekLabel,
  periodRange,
  quarterlyTdsRows,
  totals,
  type OrderFilter,
  type PaymentFilter,
  type PayoutFilter,
  type PeriodKind,
  type StatementLine,
} from "@/lib/statement";
import { formatDate } from "@/lib/dates";
import type { RecordStamps } from "@/lib/recordDates";
import { useRecordStamps } from "@/hooks/useRecordStamps";
import {
  ADMIN_GST_DETAIL_REPORTS,
  ADMIN_GST_DETAIL_REPORTS_ENABLED,
  VENDOR_GST_DETAIL_REPORTS,
  VENDOR_GST_DETAIL_REPORTS_ENABLED,
} from "@/lib/hiddenFeatures";
import { useShown } from "@/hooks/useSuperAdmin";
import { formatINR } from "@/lib/format";
import {
  b2clRows,
  b2csRows,
  cdnurRows,
  creditNoteRows,
  courierB2csRows,
  courierCreditNoteRows,
  courierInvoiceRows,
  documentsIssuedRows,
  ecoRows,
  feeInvoiceRows,
  hsnRows,
  checkRows,
  payoutRows,
  reconciliationRows,
  salesRegisterRows,
  tcsDocumentRows,
  tcsMonthlyRows,
  type CourierCreditNote,
  type CourierInvoice,
  type CreditNote,
  type FeeInvoice,
  type MoneyCheck,
  type PayoutPart,
  type PayoutTransfer,
  type TcsDocLine,
  type ReconOrder,
  type SalesInvoice,
} from "@/lib/gstReports";

// Every page of a query (PostgREST returns at most 1,000 rows at a time).
async function allRows<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
}

const chunks = <T,>(xs: T[], size = 150) => Array.from({ length: Math.ceil(xs.length / size) }, (_, i) => xs.slice(i * size, i * size + size));

interface TaxDocs {
  sales: SalesInvoice[];
  creditNotes: CreditNote[];
  fees: FeeInvoice[];
  courier: CourierInvoice[];
  courierCredits: CourierCreditNote[];
  tcsDocs: TcsDocLine[];
  transfers: PayoutTransfer[];
  checks: MoneyCheck[];
}
const NO_DOCS: TaxDocs = { sales: [], creditNotes: [], fees: [], courier: [], courierCredits: [], tcsDocs: [], transfers: [], checks: [] };

const PART_COLUMNS =
  "id, payout_id, goods_value, commission_amount, tech_fee_amount, logistics_fee_amount, fee_gst_amount, gateway_fee_amount, gateway_fee_gst_amount, courier_charge, cod_handling_charge, shipping_to_boutique, shipping_cost, tcs_amount, tds_amount, net_payable, rzp_reversed_amount";

const ALL = "__all__";
const money = (v: number) => `${formatINR(v)}`;
const cell = (v: unknown) =>
  typeof v === "number" ? v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : String(v ?? "");

function ReportTable({ rows, countColumns = [] }: { rows: Record<string, unknown>[]; countColumns?: string[] }) {
  if (!rows.length) return <p className="text-sm text-muted-foreground py-3">Nothing in this period.</p>;
  const headers = Object.keys(rows[0]);
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-[11px]">
        <thead>
          <tr className="border-y border-foreground text-left">
            {headers.map((h) => (
              <th key={h} className="py-1.5 pr-2 whitespace-nowrap font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-border">
              {headers.map((h) => (
                <td key={h} className={`py-1 pr-2 whitespace-nowrap ${typeof r[h] === "number" ? "text-right" : ""}`}>
                  {countColumns.includes(h) ? String(r[h]) : cell(r[h])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Where the statement page is: admins pick one boutique or all; a boutique
// gets its own data.
const STATEMENT_PATHS ={ admin: "/admin/statement", vendor: "/vendor/statement" } as const;

// The "Download Statement" button in the Payouts section. It opens the
// statement on its own page (pages/AdminStatement.tsx,
// pages/VendorStatement.tsx) - it used to be a pop-up (user, 4 Dec 2026).
export function StatementDownload({ admin = false }: { admin?: boolean }) {
  return (
    <Button asChild className="gap-2">
      <Link to={admin ? STATEMENT_PATHS.admin : STATEMENT_PATHS.vendor}>
        <Download className="h-4 w-4" /> Download Statement
      </Link>
    </Button>
  );
}

// The statement itself: every charge and tax per order for a period, with
// monthly GST/TCS/TDS and quarterly TDS summaries, as Excel or PDF - each
// report on its own or the whole statement. A boutique gets its own data;
// admins pick one boutique or all.
export function StatementPanel({ vendorId, admin = false }: { vendorId?: string; admin?: boolean }) {
  const today = format(new Date(), "yyyy-MM-dd");
  const [kind, setKind] = useState<PeriodKind>("monthly");
  // Hidden screens (src/lib/hiddenFeatures.ts): a super admin sees them all.
  const showGstDetail = useShown(VENDOR_GST_DETAIL_REPORTS_ENABLED);
  const showAdminGstDetail = useShown(ADMIN_GST_DETAIL_REPORTS_ENABLED);
  const [date, setDate] = useState(today);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [fy, setFy] = useState(fiscalYearOf(new Date()));
  // Weekly = one payout (client C19): the payout Wednesday it is for.
  const [payoutDay, setPayoutDay] = useState(() => payoutDayOnOrBefore(new Date()));
  const [quarter, setQuarter] = useState(() => fiscalQuarterOf(new Date()));
  const [from, setFrom] = useState(today.slice(0, 8) + "01");
  const [to, setTo] = useState(today);
  const [boutique, setBoutique] = useState<string>(vendorId ?? ALL);
  const [vendors, setVendors] = useState<{ id: string; name: string }[]>([]);
  const [orderFilter, setOrderFilter] = useState<OrderFilter>("all");
  const [payoutFilter, setPayoutFilter] = useState<PayoutFilter>("all");
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>("all");
  const [lines, setLines] = useState<StatementLine[]>([]);
  const [loading, setLoading] = useState(false);
  // Invoices (by invoice date) for the GST return reports.
  const [docs, setDocs] = useState<TaxDocs>(NO_DOCS);
  const [docsLoading, setDocsLoading] = useState(false);
  // The open tab (one per heading).
  const [tab, setTab] = useState<string>("orders");

  const [rangeFrom, rangeTo] = periodRange(kind, { date, payoutDay, month, fy, quarter, from, to });
  // Weekly: the orders are that payout's (the database's _payout_day); the
  // tax documents are by their own date in the Wed-Tue week before it. Every
  // other period is by order date.
  const weeklyPayoutDay = kind === "weekly" ? payoutDay : null;
  const payoutDayArg = weeklyPayoutDay ? { _payout_day: weeklyPayoutDay } : {};
  const allBoutiques = admin && boutique === ALL;

  useEffect(() => {
    if (admin) supabase.from("vendors").select("id, name").order("name").then(({ data }) => setVendors(data ?? []));
  }, [admin]);

  useEffect(() => {
    if (!rangeFrom || !rangeTo || rangeFrom > rangeTo) return;
    let alive = true;
    setLoading(true);
    supabase
      .rpc("statement_lines", { _vendor_id: boutique === ALL ? null : boutique, _from: rangeFrom, _to: rangeTo, ...payoutDayArg })
      .then(({ data, error }) => {
        if (!alive) return;
        setLoading(false);
        if (error) return toast.error(error.message);
        setLines(data ?? []);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- payoutDayArg is weeklyPayoutDay
  }, [boutique, rangeFrom, rangeTo, weeklyPayoutDay]);

  useEffect(() => {
    if (!rangeFrom || !rangeTo || rangeFrom > rangeTo) return;
    let alive = true;
    setDocsLoading(true);
    const vendorFilter = boutique === ALL ? null : boutique;
    const fromTs = `${rangeFrom}T00:00:00+05:30`;
    const toTs = `${format(addDays(new Date(rangeTo), 1), "yyyy-MM-dd")}T00:00:00+05:30`;
    (async () => {
      const sales = await allRows<SalesInvoice>((a, b) => {
        let q = supabase.from("invoices").select("*, invoice_lines(*)").gte("issued_at", fromTs).lt("issued_at", toTs);
        if (vendorFilter) q = q.eq("vendor_id", vendorFilter);
        return q.order("invoice_number").range(a, b);
      });
      const creditNotes = await allRows<CreditNote>((a, b) => {
        let q = supabase.from("credit_notes").select("*, credit_note_lines(*)").gte("issued_at", fromTs).lt("issued_at", toTs);
        if (vendorFilter) q = q.eq("vendor_id", vendorFilter);
        return q.order("credit_note_number").range(a, b);
      });
      const fees = await allRows<FeeInvoice>((a, b) => {
        let q = supabase.from("fee_invoices").select("*").gte("issued_at", fromTs).lt("issued_at", toTs);
        if (vendorFilter) q = q.eq("vendor_id", vendorFilter);
        return q.order("invoice_number").range(a, b);
      });
      // GST TCS by document date, and every money check, from the database.
      const [tcsRes, checksRes] = await Promise.all([
        supabase.rpc("tcs_document_lines", { _vendor_id: vendorFilter as string, _from: rangeFrom, _to: rangeTo }),
        supabase.rpc("money_checks", { _vendor_id: vendorFilter as string, _from: rangeFrom, _to: rangeTo, ...payoutDayArg }),
      ]);
      if (tcsRes.error) throw new Error(tcsRes.error.message);
      if (checksRes.error) throw new Error(checksRes.error.message);
      // The bank transfers made in the period, with their orders. Weekly: that
      // payout's (made on the Wednesday, or later that week when run by hand).
      const [payFrom, payTo] = weeklyPayoutDay
        ? [weeklyPayoutDay, format(addDays(parseISO(weeklyPayoutDay), 6), "yyyy-MM-dd")]
        : [rangeFrom, rangeTo];
      const payouts = await allRows<PayoutTransfer>((a, b) => {
        let q = supabase.from("vendor_payouts").select("*").gte("payout_date", payFrom).lte("payout_date", payTo);
        if (vendorFilter) q = q.eq("vendor_id", vendorFilter);
        return q.order("payout_date").range(a, b) as never;
      });
      const parts: PayoutPart[] = [];
      for (const ids of chunks(payouts.map((p) => p.id))) {
        const { data } = await supabase.from("vendor_orders").select(PART_COLUMNS).in("payout_id", ids);
        parts.push(...((data ?? []) as PayoutPart[]));
      }
      const names = new Map<string, string>();
      const vendorIds = [...new Set(payouts.map((p) => p.vendor_id))];
      for (const ids of chunks(vendorIds)) {
        const { data } = await supabase.from("vendors").select("id, name, boutique_code").in("id", ids);
        (data ?? []).forEach((v) => names.set(v.id, `${v.name} (${v.boutique_code ?? ""})`));
      }
      const transfers = payouts.map((p) => ({
        ...p,
        vendor_name: names.get(p.vendor_id) ?? "",
        parts: parts.filter((x) => x.payout_id === p.id),
      }));
      // AllBoutiqs' own side: its invoices to customers (COD fee, shipping)
      // and its credit notes on them.
      let courier: CourierInvoice[] = [];
      let courierCredits: CourierCreditNote[] = [];
      if (admin) {
        courier = await allRows<CourierInvoice>((a, b) =>
          supabase.from("platform_invoices").select("*").gte("issued_at", fromTs).lt("issued_at", toTs).order("invoice_number").range(a, b),
        );
        courierCredits = await allRows<CourierCreditNote>((a, b) =>
          supabase
            .from("platform_credit_notes")
            .select("*")
            .gte("issued_at", fromTs)
            .lt("issued_at", toTs)
            .order("credit_note_number")
            .range(a, b),
        );
      }
      return { sales, creditNotes, fees, courier, courierCredits, tcsDocs: tcsRes.data ?? [], transfers, checks: checksRes.data ?? [] };
    })()
      .then((d) => alive && setDocs(d))
      .catch((e: Error) => alive && toast.error(e.message))
      .finally(() => alive && setDocsLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- payoutDayArg is weeklyPayoutDay
  }, [admin, boutique, rangeFrom, rangeTo, weeklyPayoutDay]);

  // Admins: the order behind each boutique part, for the order-by-order check.
  // Created / Last updated of each boutique order in the statement (the
  // statement_lines RPC has only the order date).
  const partStamps = useRecordStamps("vendor_orders", lines.map((l) => l.vendor_order_id));

  const [orderByVendorOrder, setOrderByVendorOrder] = useState<Map<string, ReconOrder>>(new Map());
  useEffect(() => {
    if (!admin || !lines.length) return;
    let alive = true;
    (async () => {
      const voToOrder = new Map<string, string>();
      for (const ids of chunks(lines.map((l) => l.vendor_order_id))) {
        const { data } = await supabase.from("vendor_orders").select("id, order_id").in("id", ids);
        (data ?? []).forEach((v) => voToOrder.set(v.id, v.order_id));
      }
      const orders = new Map<string, ReconOrder>();
      for (const ids of chunks([...new Set(voToOrder.values())])) {
        const { data } = await supabase.from("orders").select("id, total, shipping_cost, cod_charge, payment_method, created_at, updated_at").in("id", ids);
        (data ?? []).forEach((o) =>
          orders.set(o.id, {
            id: o.id,
            total: Number(o.total),
            shipping_cost: Number(o.shipping_cost ?? 0),
            cod_charge: Number(o.cod_charge ?? 0),
            payment_method: o.payment_method,
            created_at: o.created_at,
            updated_at: o.updated_at,
          }),
        );
      }
      const out = new Map<string, ReconOrder>();
      voToOrder.forEach((orderId, voId) => {
        const o = orders.get(orderId);
        if (o) out.set(voId, o);
      });
      return out;
    })().then((m) => alive && setOrderByVendorOrder(m));
    return () => {
      alive = false;
    };
  }, [admin, lines]);

  const filtered = useMemo(
    () => applyFilters(lines, { order: orderFilter, payout: payoutFilter, payment: paymentFilter }),
    [lines, orderFilter, payoutFilter, paymentFilter],
  );
  const reports = useMemo(() => {
    // A part's COD fee / shipping invoice - not its cancellation fee invoice.
    const courierByVo = new Map(docs.courier.filter((c) => !c.order_cancellation_id).map((c) => [c.vendor_order_id, c]));
    const courierCreditByVo = new Map(docs.courierCredits.map((c) => [c.vendor_order_id, c]));
    const docStamps = new Map<string, RecordStamps>([
      ...docs.sales.map((i) => [i.invoice_number, i] as const),
      ...docs.creditNotes.map((c) => [c.credit_note_number, c] as const),
    ]);
    return {
      orders: orderRows(filtered, allBoutiques, partStamps, admin),
      gst: monthlyGstRows(filtered, allBoutiques),
      tds: quarterlyTdsRows(filtered, allBoutiques),
      sales: salesRegisterRows(docs.sales, allBoutiques),
      b2cs: b2csRows(docs.sales, docs.creditNotes, allBoutiques),
      b2cl: b2clRows(docs.sales, allBoutiques),
      creditNotes: creditNoteRows(docs.creditNotes, allBoutiques),
      cdnur: cdnurRows(docs.creditNotes, allBoutiques),
      hsn: hsnRows(docs.sales, docs.creditNotes, allBoutiques),
      docsIssued: documentsIssuedRows(docs.sales, docs.creditNotes, allBoutiques),
      eco: ecoRows(docs.sales, docs.creditNotes, allBoutiques),
      itc: feeInvoiceRows(docs.fees, allBoutiques),
      tcs: tcsMonthlyRows(docs.tcsDocs, allBoutiques),
      tcsDocs: tcsDocumentRows(docs.tcsDocs, allBoutiques, docStamps),
      payouts: payoutRows(docs.transfers, allBoutiques),
      checks: checkRows(docs.checks),
      courier: courierInvoiceRows(docs.courier),
      courierCredits: courierCreditNoteRows(docs.courierCredits),
      courierB2cs: courierB2csRows(docs.courier, docs.courierCredits),
      recon: reconciliationRows(filtered, orderByVendorOrder, courierByVo, courierCreditByVo),
    };
  }, [filtered, allBoutiques, docs, orderByVendorOrder, partStamps, admin]);
  const t = totals(filtered);
  const mismatches = docs.checks.filter((c) => Number(c.difference) !== 0).length;
  const who = allBoutiques ? "all-boutiques" : (vendors.find((v) => v.id === boutique)?.name ?? "boutique").replace(/\W+/g, "-").toLowerCase();
  const fileBase = weeklyPayoutDay
    ? `allboutiqs-statement-${who}-payout-${weeklyPayoutDay}`
    : `allboutiqs-statement-${who}-${rangeFrom}-to-${rangeTo}`;
  const titleLine = weeklyPayoutDay
    ? `Statement · ${payoutWeekLabel(weeklyPayoutDay)}`
    : `Statement ${formatDate(new Date(rangeFrom))} - ${formatDate(new Date(rangeTo))}`;

  const SHEETS = {
    orders: { name: "Orders", rows: reports.orders },
    gst: { name: "Monthly GST & TCS", rows: reports.gst },
    tds: { name: "TDS by quarter", rows: reports.tds },
    sales: { name: "GSTR-1 Sales register", rows: reports.sales },
    b2cs: { name: "GSTR-1 B2CS", rows: reports.b2cs },
    b2cl: { name: "GSTR-1 B2CL", rows: reports.b2cl },
    creditNotes: { name: "GSTR-1 Credit notes", rows: reports.creditNotes },
    cdnur: { name: "GSTR-1 CDNUR", rows: reports.cdnur },
    hsn: { name: "GSTR-1 HSN summary", rows: reports.hsn },
    docsIssued: { name: "GSTR-1 Documents issued", rows: reports.docsIssued },
    eco: { name: "GSTR-1 Table 14 (ECO)", rows: reports.eco },
    itc: { name: admin ? "Fee invoices (B2B)" : "ITC - AllBoutiqs fee invoices", rows: reports.itc },
    tcs: { name: admin ? "GSTR-8 TCS" : "GST TCS (AllBoutiqs GSTR-8)", rows: reports.tcs },
    tcsDocs: { name: "GST TCS by document", rows: reports.tcsDocs },
    payouts: { name: "Payouts", rows: reports.payouts },
    checks: { name: "Checks", rows: reports.checks },
    courier: { name: "AllBoutiqs invoices to customers", rows: reports.courier },
    courierCredits: { name: "AllBoutiqs credit notes", rows: reports.courierCredits },
    courierB2cs: { name: "AllBoutiqs B2CS", rows: reports.courierB2cs },
    recon: { name: "Order check", rows: reports.recon },
  } as const;
  type SheetKey = keyof typeof SHEETS;
  // The tax reports below the statement: [key, title, what it is for, admins only].
  const TAX_SECTIONS: [SheetKey, string, string, boolean][] = [
    ["sales", "GSTR-1 · Sales register", "Every line of every customer tax invoice issued in the period (by invoice date).", false],
    [
      "b2cs",
      "GSTR-1 · B2CS",
      "Sales to customers by place of supply and GST rate, less credit notes, through AllBoutiqs (e-commerce GSTIN).",
      false,
    ],
    ["b2cl", "GSTR-1 · B2CL", "Inter-state invoices above ₹1,00,000.", false],
    [
      "creditNotes",
      "GSTR-1 · Credit notes",
      "Issued in your name for returned pieces and for orders cancelled or not delivered after their invoice - they reduce your sales.",
      false,
    ],
    ["cdnur", "GSTR-1 · CDNUR", "Credit notes against B2CL invoices.", false],
    ["hsn", "GSTR-1 · HSN summary", "Table 12, less credit notes.", false],
    ["docsIssued", "GSTR-1 · Documents issued", "Table 13 - the invoice and credit note numbers used.", false],
    ["eco", "GSTR-1 · Table 14", "Supplies made through AllBoutiqs, which collects TCS on them - less credit notes.", false],
    [
      "itc",
      admin ? "AllBoutiqs fee invoices (its GSTR-1 B2B)" : "ITC · AllBoutiqs fee invoices",
      admin
        ? "Commission, technology fee and courier & logistics invoices to boutiques - report these as B2B so each boutique sees them in GSTR-2B."
        : "GST on AllBoutiqs' commission, technology fee and courier & logistics charge - claim it as input tax credit (GSTR-3B 4A(5)) once it shows in GSTR-2B.",
      false,
    ],
    [
      "tcs",
      admin ? "GSTR-8 · GST TCS by boutique" : "GST TCS collected by AllBoutiqs",
      admin
        ? "By tax invoice / credit note month (the GSTR-1 dates) - file in GSTR-8 by the 10th. Each boutique's statement shows the same figures."
        : "By tax invoice / credit note month, as AllBoutiqs files it in GSTR-8 - accept it on the GST portal and it reaches your cash ledger.",
      false,
    ],
    [
      "tcsDocs",
      "GST TCS by document",
      "Each tax invoice and credit note with its TCS - over an order's documents it adds up to exactly the TCS taken off its payout.",
      false,
    ],
    [
      "payouts",
      "Payouts",
      "Each bank transfer in the period with its UTR (match it with your bank statement) and every amount its orders add up to.",
      false,
    ],
    [
      "checks",
      "Checks",
      "Every figure that has to agree with another - payout, fees, GST, invoices less credit notes, TCS, fee invoices, transfers, return refunds - with the difference. All 0.00 = everything matches to the paisa.",
      false,
    ],
    [
      "courier",
      "AllBoutiqs invoices to customers",
      "AllBoutiqs' own invoices to customers for the COD fee - 3% + GST - and a customer's cancellation fee - 5%, GST included (its GSTR-1, B2C).",
      true,
    ],
    [
      "courierCredits",
      "AllBoutiqs credit notes to customers",
      "On those invoices, when the order part is cancelled - the customer never paid the COD fee, or got the shipping charge back.",
      true,
    ],
    [
      "courierB2cs",
      "AllBoutiqs invoices to customers · B2CS",
      "Those invoices less their credit notes, by place of supply - AllBoutiqs' GSTR-1 B2CS.",
      true,
    ],
    [
      "recon",
      "Order check",
      "Customer paid - refunded to customer - fee kept from them = boutique goods (after returns) + shipping and COD fee; and boutique goods - fees (incl. the courier & logistics charge) - taxes - payout = 0.",
      true,
    ],
  ];
  // Some reports are hidden from boutiques, and some from admins who aren't
  // super admins, for now (src/lib/hiddenFeatures.ts).
  const shownTaxSections = TAX_SECTIONS.filter(([key, , , adminOnly]) =>
    admin
      ? showAdminGstDetail || !ADMIN_GST_DETAIL_REPORTS.includes(key)
      : !adminOnly && (showGstDetail || !VENDOR_GST_DETAIL_REPORTS.includes(key)),
  );
  const taxKeys = shownTaxSections.map(([k]) => k);
  const excel = (keys: SheetKey[], suffix = "") =>
    buildWorkbookSheets(keys.map((k) => SHEETS[k]), `${fileBase}${suffix}.xlsx`);
  // Wide tables print in bands of columns, each repeating these (the first
  // two a table has), so nothing is cut off at the page edge.
  const PRINT = {
    landscape: true,
    fitWideTables: true,
    keyHeaders: ["Boutique", "Order no.", "Invoice no.", "Credit note no.", "Document no.", "Month", "Check", "Reference"],
  };
  const pdf = (elementId: string, label: string) =>
    printElement(document.getElementById(elementId), `${label} - ${titleLine}`, PRINT);

  // The whole statement prints every tab, not just the open one.
  const pdfAll = () => {
    const el = document.getElementById("statement-all");
    if (!el) return;
    const copy = el.cloneNode(true) as HTMLElement;
    copy.querySelectorAll('[role="tablist"]').forEach((n) => n.remove());
    copy.querySelectorAll('[role="tabpanel"]').forEach((n) => {
      n.setAttribute("data-state", "active");
      n.removeAttribute("hidden");
    });
    printElement(copy, `Statement - ${titleLine}`, PRINT);
  };

  // One tab per heading: the statement's three, then the tax reports shown
  // to this user.
  const TAX_COUNT_COLUMNS = ["Orders", "Qty", "Pieces", "Total quantity", "Total number", "Cancelled", "Rate %", "GST rate %"];
  const sections: { key: SheetKey; title: string; note?: string; countColumns?: string[]; tax?: boolean }[] = [
    { key: "orders", title: "Orders, charges & taxes" },
    {
      key: "gst",
      title: "Monthly GST, GST TCS & TDS summary",
      note:
        "By order date. GST TCS is 0.25% CGST + 0.25% SGST when the customer is in the boutique's state, else 0.5% IGST, on the net taxable value after returns. For GSTR-8 use the \"GST TCS\" tab - by tax invoice / credit note date; both add up to the same TCS over an order's life.",
      countColumns: ["Orders"],
    },
    { key: "tds", title: "Income-tax TDS by quarter", countColumns: ["Orders"] },
    ...shownTaxSections.map(([key, title, note]) => ({ key, title, note, countColumns: TAX_COUNT_COLUMNS, tax: true })),
  ];
  const activeTab = sections.some((s) => s.key === tab) ? tab : "orders";

  const sectionButtons = (key: SheetKey, elementId: string, disabled = false) => (
    <span className="flex gap-1 print:hidden">
      <Button variant="outline" size="sm" className="h-8 gap-1 text-xs" disabled={disabled} onClick={() => excel([key], `-${key}`)}>
        <FileSpreadsheet className="h-3.5 w-3.5" /> Download Excel
      </Button>
      <Button
        variant="outline"
        size="sm"
        className="h-8 gap-1 text-xs"
        disabled={disabled}
        onClick={() => pdf(elementId, SHEETS[key].name)}
      >
        <FileText className="h-3.5 w-3.5" /> Download PDF
      </Button>
    </span>
  );

  return (
    <div className="space-y-5 [&>*]:min-w-0">
      <p className="text-sm text-muted-foreground">
        Every charge and tax per order (by order date), with the monthly GST, GST TCS and income-tax TDS summary
        and TDS by quarter; then the GST return reports - GSTR-1 tables from the tax invoices (by invoice date), the
        AllBoutiqs fee invoices for input tax credit, GST TCS and payouts - as Excel or PDF.
      </p>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1.5">
          <Label>Period</Label>
          <Select value={kind} onValueChange={(v) => setKind(v as PeriodKind)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="daily">Daily</SelectItem>
              <SelectItem value="weekly">Weekly (Wed–Tue)</SelectItem>
              <SelectItem value="monthly">Monthly</SelectItem>
              <SelectItem value="quarterly">Quarterly</SelectItem>
              <SelectItem value="yearly">Financial year</SelectItem>
              <SelectItem value="custom">Custom dates</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>
            {kind === "custom"
              ? "From - to"
              : kind === "yearly"
                ? "Year"
                : kind === "quarterly"
                  ? "Quarter"
                  : kind === "monthly"
                    ? "Month"
                    : kind === "weekly"
                      ? "Payout"
                      : "Date"}
          </Label>
          {kind === "daily" && <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />}
          {kind === "weekly" && (
            <>
              <Select value={payoutDay} onValueChange={setPayoutDay}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {payoutDayChoices().map((d) => (
                    <SelectItem key={d} value={d}>
                      {payoutWeekLabel(d)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                The orders paid that Wednesday: delivered by Monday 23:59, with the 24-hour return window closed
                before the Tuesday 23:59 IST cut-off.
              </p>
            </>
          )}
          {kind === "quarterly" && (
            <Select value={`${fy}-${quarter}`} onValueChange={(v) => {
              const [y, q] = v.split("-").map(Number);
              setFy(y);
              setQuarter(q);
            }}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[0, 1, 2].flatMap((back) => {
                  const y = fiscalYearOf(new Date()) - back;
                  // This year's quarters up to the current one.
                  return [4, 3, 2, 1].filter((q) => back > 0 || q <= fiscalQuarterOf(new Date())).map((q) => (
                    <SelectItem key={`${y}-${q}`} value={`${y}-${q}`}>
                      Q{q} FY {y}-{String((y + 1) % 100).padStart(2, "0")} ({QUARTER_MONTHS[q - 1]} {q === 4 ? y + 1 : y})
                    </SelectItem>
                  ));
                })}
              </SelectContent>
            </Select>
          )}
          {kind === "monthly" && <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />}
          {kind === "yearly" && (
            <Select value={String(fy)} onValueChange={(v) => setFy(Number(v))}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[0, 1, 2].map((back) => {
                  const y = fiscalYearOf(new Date()) - back;
                  return (
                    <SelectItem key={y} value={String(y)}>
                      FY {y}-{String((y + 1) % 100).padStart(2, "0")}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          )}
          {kind === "custom" && (
            <div className="flex gap-2">
              <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From" />
              <Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} aria-label="To" />
            </div>
          )}
        </div>
        {admin && (
          <div className="space-y-1.5">
            <Label>Boutique</Label>
            <Select value={boutique} onValueChange={setBoutique}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All boutiques</SelectItem>
                {vendors.map((v) => (
                  <SelectItem key={v.id} value={v.id}>
                    {v.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        <div className="space-y-1.5 sm:col-span-2 lg:col-span-4">
          <Label>Show</Label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 lg:max-w-3xl">
            <Select value={orderFilter} onValueChange={(v) => setOrderFilter(v as OrderFilter)}>
              <SelectTrigger className="text-xs" aria-label="Order status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ORDER_FILTERS.map(([v, l]) => (
                  <SelectItem key={v} value={v}>
                    {l}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={payoutFilter} onValueChange={(v) => setPayoutFilter(v as PayoutFilter)}>
              <SelectTrigger className="text-xs" aria-label="Payout">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAYOUT_FILTERS.map(([v, l]) => (
                  <SelectItem key={v} value={v}>
                    {l}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={paymentFilter} onValueChange={(v) => setPaymentFilter(v as PaymentFilter)}>
              <SelectTrigger className="text-xs" aria-label="Payment type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAYMENT_FILTERS.map(([v, l]) => (
                  <SelectItem key={v} value={v}>
                    {l}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-y border-border py-3">
        <p className="text-sm">
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin inline" />
          ) : (
            <>
              <span className="font-medium">{t.orders} orders</span> · product value {money(t.productValue)} · GST{" "}
              {money(t.gst)} · platform fees incl. GST {money(t.fees)} · payment processing fee incl. GST{" "}
              {money(t.processing)} · courier & logistics {money(t.courier)} · TCS{" "}
              {money(t.tcs)} · TDS {money(t.tds)} · <span className="font-medium">net payout {money(t.payout)}</span>
            </>
          )}
        </p>
        <div className="flex gap-2">
          <Button variant="outline" className="gap-2" disabled={loading} onClick={() => excel(["orders", "gst", "tds", ...taxKeys])}>
            <FileSpreadsheet className="h-4 w-4" /> Whole statement · Excel
          </Button>
          <Button variant="outline" className="gap-2" disabled={loading} onClick={pdfAll}>
            <FileText className="h-4 w-4" /> Whole statement · PDF
          </Button>
        </div>
      </div>

      <div id="statement-all" className="space-y-4 text-foreground">
        <div className="hidden print:block">
          <p className="text-lg font-bold">AllBoutiqs · {titleLine}</p>
          <p className="text-xs">{allBoutiques ? "All boutiques" : vendors.find((v) => v.id === boutique)?.name ?? ""}</p>
        </div>
        {!docsLoading && taxKeys.includes("checks") && (
          <p
            className={`rounded-md border p-2 text-sm ${
              mismatches ? "border-destructive text-destructive" : "border-green-600/40 text-green-700"
            }`}
          >
            {mismatches
              ? `${mismatches} of ${docs.checks.length} checks don't match - see the Checks tab.`
              : `${docs.checks.length} checks - everything matches to the paisa.`}
          </p>
        )}
        {/* Every heading is its own tab (user, 4 Dec 2026), each with its own
            Excel and PDF. All tabs stay in the page (forceMount) so the
            whole statement can still be printed in one go (pdfAll). */}
        <Tabs value={activeTab} onValueChange={setTab}>
          <TabsList className="h-auto flex-wrap justify-start gap-1 print:hidden">
            {sections.map((s) => (
              <TabsTrigger key={s.key} value={s.key} className="text-xs">
                {s.title}
              </TabsTrigger>
            ))}
          </TabsList>
          {sections.map((s) => {
            const waiting = s.tax ? docsLoading : loading;
            return (
              <TabsContent key={s.key} value={s.key} forceMount className="mt-4 data-[state=inactive]:hidden">
                <section id={`statement-${s.key}`} className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold">{s.title}</h3>
                    {sectionButtons(s.key, `statement-${s.key}`, waiting)}
                  </div>
                  {s.note && <p className="text-xs text-muted-foreground">{s.note}</p>}
                  {waiting ? (
                    <p className="text-sm text-muted-foreground">
                      <Loader2 className="h-4 w-4 animate-spin inline" /> {s.tax ? "Loading invoices…" : "Loading…"}
                    </p>
                  ) : (
                    <ReportTable rows={SHEETS[s.key].rows} countColumns={s.countColumns} />
                  )}
                </section>
              </TabsContent>
            );
          })}
        </Tabs>
      </div>
    </div>
  );
}
