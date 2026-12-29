import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { formatINR } from "@/lib/format";
import { formatDateInWordsWithDay } from "@/lib/dates";
import { useGoodsSplitter } from "@/lib/orderAmounts";
import { GoodsSplitRows } from "@/components/GoodsSplitRows";
import { paymentModeLine } from "@/lib/paymentMode";
import { pixelPurchase } from "@/lib/metaPixel";
import { formatPhone, toE164 } from "@/lib/authIdentifier";
import type { GuestPlaced, GuestVia } from "@/lib/guestCheckout";

interface PlacedOrder {
  id: string;
  payment_method: string;
  payment_status: string;
  // How it was paid online (UPI, card, ...) - see src/lib/paymentMode.ts.
  paid_via?: string | null;
  subtotal: number;
  shipping_cost: number;
  discount_amount: number;
  discount_code: string | null;
  cod_charge: number;
  total: number;
  wallet_amount: number;
  created_at: string;
  customer_name: string;
  shipping_address: { address_line1?: string; address_line2?: string; city?: string; state?: string; pincode?: string } | null;
  estimated_delivery_date: string | null;
  order_items: {
    id: string;
    product_id: string;
    product_title: string;
    variant_title: string | null;
    quantity: number;
    price: number;
    discount_amount: number | null;
    customisation_price: number | null;
  }[];
}

const isPlaced = (o: Pick<PlacedOrder, "payment_method" | "payment_status">) =>
  o.payment_method === "cod" || ["paid", "refunded"].includes(o.payment_status);

// "Your order is placed" with what was ordered - loaded from the order
// itself, so it is the same after a refresh or when the phone reopens the
// tab (Extra list G: it used to live only in the open page, and a refresh
// showed an empty cart). Calls onMissing when the order isn't this
// customer's or isn't placed.
// guest: placed without signing in. onLoaded runs once the order has been
// read (a guest's is then handed to their account, after which this session
// can't read it, and it answers which detail that account has), and a
// refresh shows the short version from `guest`.
export function OrderPlacedSummary({
  orderId,
  onMissing,
  guest = null,
  onLoaded,
}: {
  orderId: string;
  onMissing: () => void;
  guest?: GuestPlaced | null;
  onLoaded?: (orderId: string) => void | Promise<GuestVia | null | void>;
}) {
  const [order, setOrder] = useState<PlacedOrder | null>(null);
  const [unreadable, setUnreadable] = useState(false);
  // Guest: the hand-over's answer. undefined while it runs.
  const [handOver, setHandOver] = useState<{ via: GuestVia | null } | undefined>(undefined);
  const loadedRef = useRef(onLoaded);
  loadedRef.current = onLoaded;
  const hasGuest = !!guest;
  // Product value / customisation / GST, as checkout showed them.
  const splitGoods = useGoodsSplitter(order?.order_items.map((i) => i.product_id) ?? []);

  useEffect(() => {
    let cancelled = false;
    supabase
      .from("orders")
      // "*": paid_via exists only from migration 20261124100000 on.
      .select(
        "*, order_items(id, product_id, product_title, variant_title, quantity, price, discount_amount, customisation_price)",
      )
      .eq("id", orderId)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled) return;
        if (!data || !isPlaced(data)) {
          // A guest's order already in their account: the short version.
          if (hasGuest) setUnreadable(true);
          else onMissing();
        } else {
          setOrder(data as unknown as PlacedOrder);
          // Meta Pixel Purchase - once per order (a refresh doesn't count again).
          pixelPurchase(data as unknown as PlacedOrder);
          // Not tied to `cancelled`: the hand-over ends the guest session,
          // and the page must still get its answer after that re-render.
          void Promise.resolve(loadedRef.current?.(data.id))
            .catch(() => null)
            .then((via) => setHandOver({ via: via ?? null }));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [orderId, onMissing, hasGuest]);

  if (!order && unreadable && guest) {
    return (
      <div className="store-container py-14 md:py-20">
        <div className="mx-auto max-w-lg text-center">
          <span className="mx-auto flex h-20 w-20 items-center justify-center rounded-full border border-gold/40 bg-ivory">
            <CheckCircle className="h-9 w-9 text-gold" strokeWidth={1.5} />
          </span>
          <p className="eyebrow mt-8 text-gold">Thank you</p>
          <h1 className="mt-3 font-serif text-4xl leading-tight md:text-5xl">
            Your order is <em className="font-normal text-primary">placed</em>
          </h1>
          <p className="mt-6 inline-flex items-center gap-2 border border-border bg-ivory px-4 py-2 text-sm">
            Order <span className="font-mono font-medium">#{orderId.slice(0, 8).toUpperCase()}</span>
          </p>
          <GuestAccountNote guest={guest} via={guest.via ?? null} />
        </div>
        <PlacedActions orderId={orderId} guest />
      </div>
    );
  }

  if (!order) {
    return (
      <div className="flex justify-center py-40">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const a = order.shipping_address ?? {};
  const place = [a.city, a.state].filter(Boolean).join(", ");
  return (
    <div className="store-container py-14 md:py-20">
      <div className="mx-auto max-w-lg text-center">
        <span className="mx-auto flex h-20 w-20 items-center justify-center rounded-full border border-gold/40 bg-ivory">
          <CheckCircle className="h-9 w-9 text-gold" strokeWidth={1.5} />
        </span>
        <p className="eyebrow mt-8 text-gold">Thank you</p>
        <h1 className="mt-3 font-serif text-4xl leading-tight md:text-5xl">
          Your order is <em className="font-normal text-primary">placed</em>
        </h1>
        <p className="mt-4 text-muted-foreground">
          {/* How it was paid: "Paid by UPI", or "Pay ₹X in cash when it arrives"
              for Cash on Delivery (client, 24 Nov 2026). */}
          {paymentModeLine(order, Number(order.total), formatINR)}. We've emailed you the details.
        </p>
        <p className="mt-6 inline-flex items-center gap-2 border border-border bg-ivory px-4 py-2 text-sm">
          Order <span className="font-mono font-medium">#{order.id.slice(0, 8).toUpperCase()}</span>
        </p>
        {guest && <GuestAccountNote guest={guest} via={handOver ? handOver.via ?? guest.via ?? null : undefined} />}
      </div>

      <section aria-label="Order summary" className="mx-auto mt-10 max-w-lg border border-border bg-ivory p-5 text-sm md:p-6">
        <ul className="divide-y divide-border">
          {order.order_items.map((i) => (
            <li key={i.id} className="flex justify-between gap-4 py-3 first:pt-0">
              <div className="min-w-0">
                <p className="line-clamp-2">{i.product_title}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {i.variant_title && i.variant_title !== "Default" ? `${i.variant_title} · ` : ""}Qty {i.quantity}
                </p>
              </div>
              <span className="shrink-0 tabular-nums">{formatINR(Number(i.price) * i.quantity)}</span>
            </li>
          ))}
        </ul>
        <dl className="mt-3 space-y-1.5 border-t border-border pt-3">
          {(() => {
            const split = splitGoods(order.order_items, order);
            return split ? (
              <GoodsSplitRows split={split} list format={formatINR} valueClassName="tabular-nums" />
            ) : (
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Subtotal</dt>
                <dd className="tabular-nums">{formatINR(order.subtotal)}</dd>
              </div>
            );
          })()}
          {Number(order.discount_amount) > 0 && (
            <div className="flex justify-between text-primary">
              <dt>Discount{order.discount_code ? ` (${order.discount_code})` : ""}</dt>
              <dd className="tabular-nums">-{formatINR(order.discount_amount)}</dd>
            </div>
          )}
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Delivery</dt>
            <dd className="tabular-nums">{Number(order.shipping_cost) > 0 ? formatINR(order.shipping_cost) : "Free"}</dd>
          </div>
          {Number(order.cod_charge) > 0 && (
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Cash on Delivery fee (incl. GST)</dt>
              <dd className="tabular-nums">{formatINR(order.cod_charge)}</dd>
            </div>
          )}
          <div className="flex justify-between border-t border-border pt-2 text-base font-medium">
            <dt>Total</dt>
            <dd className="tabular-nums">{formatINR(order.total)}</dd>
          </div>
          {Number(order.wallet_amount) > 0 && (
            <div className="flex justify-between text-muted-foreground">
              <dt>Paid from your wallet</dt>
              <dd className="tabular-nums">{formatINR(order.wallet_amount)}</dd>
            </div>
          )}
        </dl>
        <div className="mt-4 space-y-1 border-t border-border pt-4 text-muted-foreground">
          <p>
            <span className="text-foreground">Delivering to</span> {order.customer_name},{" "}
            {[a.address_line1, a.address_line2, place && a.pincode ? `${place} ${a.pincode}` : place].filter(Boolean).join(", ")}
          </p>
          {order.estimated_delivery_date && (
            <p>
              <span className="text-foreground">Expected by</span> {formatDateInWordsWithDay(order.estimated_delivery_date)}
            </p>
          )}
        </div>
      </section>

      <PlacedActions orderId={order.id} guest={!!guest} />
    </div>
  );
}

// Where a guest's order went, and how to see it later (user, 17 Dec 2026:
// name the account it went to, by mobile number or by email). The order
// goes to the account with the typed mobile number, else a new one with it,
// never by email (client, 29 Dec 2026, point 6; guest_checkout_account);
// `via` is "mobile" since then. Only what the shopper typed is shown, never the
// account's other details. via: undefined = the hand-over is still running,
// null = not known (the sweep finishes it within minutes).
function GuestAccountNote({ guest, via }: { guest: GuestPlaced; via: GuestVia | null | undefined }) {
  const email = <span className="break-all font-medium text-foreground">{guest.email}</span>;
  const mobile = <span className="font-medium text-foreground">{formatPhone(toE164(guest.phone)) || guest.phone}</span>;
  return (
    <div className="mx-auto mt-6 max-w-md border border-gold/40 bg-ivory px-5 py-4 text-left text-sm leading-relaxed">
      <p>
        We've emailed the details to <span className="break-all font-medium">{guest.email}</span>.
      </p>
      <p className="mt-1.5 text-muted-foreground" aria-live="polite">
        {via === undefined ? (
          <span className="inline-flex items-center gap-2">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Adding the order to your AllBoutiqs account...
          </span>
        ) : via === "mobile" ? (
          <>
            The order is in your AllBoutiqs account for {mobile}. To track it, sign in with this mobile number and a
            one-time code, then open My Orders.
          </>
        ) : via === "email" ? (
          <>
            The order is in your AllBoutiqs account for {email}. To track it, sign in with this email and a one-time
            code, then open My Orders.
          </>
        ) : via === "both" ? (
          <>
            The order is in your AllBoutiqs account for {email} and {mobile}. To track it, sign in with either and a
            one-time code, then open My Orders.
          </>
        ) : (
          <>
            The order is being added to your AllBoutiqs account for {mobile}; it can take a few minutes. To
            track it, sign in with this mobile number and a one-time code, then open My Orders.
          </>
        )}
      </p>
    </div>
  );
}

function PlacedActions({ orderId, guest }: { orderId: string; guest: boolean }) {
  return (
    <div className="mx-auto mt-8 flex max-w-lg flex-col justify-center gap-3 sm:flex-row">
      <Link
        to={`/orders?focus=${orderId}`}
        className="inline-flex h-12 items-center justify-center border border-foreground px-8 text-[11px] font-medium uppercase tracking-[0.22em] hover:bg-foreground hover:text-background"
      >
        {guest ? "Sign in to track" : "Track your order"}
      </Link>
      <Link
        to="/"
        className="inline-flex h-12 items-center justify-center bg-primary px-8 text-[11px] font-medium uppercase tracking-[0.22em] text-primary-foreground hover:bg-maroon-deep"
      >
        Continue shopping
      </Link>
    </div>
  );
}
