import { errorMessage, serviceClient } from "../_shared/auth.ts";
import { documentFromLink } from "../_shared/ewayBillLink.ts";
import { challanPdf, invoicePdf } from "../_shared/documentPdf.ts";

// The tax invoice or delivery challan PDF behind a courier's short link
// (_shared/ewayBillLink.ts), sent as ewaybill_invoice with an e-way bill
// booking:
//   GET /functions/v1/document-pdf/<invoice|challan>-<id>-<expiry>-<signature>.pdf
// No sign-in - Shiprocket fetches it from its servers. The link's signature
// is the permission: it only ever opens that one document, until the link
// runs out. Anything else is a plain 404.

const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

Deno.serve(async (req) => {
  if (req.method !== "GET" && req.method !== "HEAD") return new Response("Method not allowed", { status: 405 });
  try {
    const token = new URL(req.url).pathname.split("/").pop() ?? "";
    const doc = await documentFromLink(token);
    if (!doc) return notFound();

    const supabase = serviceClient();
    const pdf = doc.kind === "invoice" ? await invoicePdf(supabase, doc.id) : await challanPdf(supabase, doc.id);
    if (!pdf) return notFound();

    // Who fetched it shows whether the courier ever reads the PDF.
    console.log("document-pdf served", doc.kind, pdf.number, req.method, req.headers.get("user-agent") ?? "-");
    return new Response(req.method === "HEAD" ? null : new Uint8Array(pdf.bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Length": String(pdf.bytes.byteLength),
        "Content-Disposition": `inline; filename="${pdf.filename}"`,
        "Cache-Control": "private, max-age=3600",
        "X-Robots-Tag": "noindex",
      },
    });
  } catch (e) {
    console.error("document-pdf failed", errorMessage(e));
    return new Response("Temporarily unavailable", { status: 503, headers: { "Cache-Control": "no-store" } });
  }
});
