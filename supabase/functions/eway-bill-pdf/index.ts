import { errorMessage, serviceClient } from "../_shared/auth.ts";
import { ewayBillIdFromLink } from "../_shared/ewayBillLink.ts";

// The e-way bill PDF behind a courier's short link (_shared/ewayBillLink.ts):
//   GET /functions/v1/eway-bill-pdf/<bill id>-<expiry>-<signature>.pdf
// No sign-in - Shiprocket fetches it from its servers. The link's signature
// is the permission: it only ever opens that one bill's PDF, until the link
// runs out or the bill is cancelled. Anything else is a plain 404.

const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

Deno.serve(async (req) => {
  if (req.method !== "GET" && req.method !== "HEAD") return new Response("Method not allowed", { status: 405 });
  try {
    const token = new URL(req.url).pathname.split("/").pop() ?? "";
    const billId = await ewayBillIdFromLink(token);
    if (!billId) return notFound();

    const supabase = serviceClient();
    const { data: bill, error } = await supabase
      .from("eway_bills")
      .select("ewb_number, pdf_path, status")
      .eq("id", billId)
      .maybeSingle();
    if (error) throw error;
    if (!bill?.pdf_path || bill.status === "cancelled") return notFound();

    const { data: file, error: fileErr } = await supabase.storage.from("eway-bills").download(bill.pdf_path);
    if (fileErr || !file) throw fileErr ?? new Error("no file");

    // Who fetched it shows whether the courier ever reads the PDF.
    console.log("eway-bill-pdf served", bill.ewb_number, req.method, req.headers.get("user-agent") ?? "-");
    return new Response(req.method === "HEAD" ? null : file, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Length": String(file.size),
        "Content-Disposition": `inline; filename="eway-bill-${bill.ewb_number}.pdf"`,
        "Cache-Control": "private, max-age=3600",
        "X-Robots-Tag": "noindex",
      },
    });
  } catch (e) {
    console.error("eway-bill-pdf failed", errorMessage(e));
    return new Response("Temporarily unavailable", { status: 503, headers: { "Cache-Control": "no-store" } });
  }
});
