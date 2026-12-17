import { Link, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { ArrowRight, Lock, Minus, Plus, ShieldCheck, ShoppingBag, X } from "lucide-react";
import { useCartStore } from "@/stores/cartStore";
import { useUiStore } from "@/stores/uiStore";
import { chargeLabel, customisationPrice, customisationSummary } from "@/lib/customisation";
import { CartShippingEstimate } from "@/components/CartShippingEstimate";
import { useStoreCategories } from "@/hooks/useStorefront";
import { SmartImage } from "@/components/storefront/SmartImage";
import { BrandPlaceholder } from "@/components/storefront/BrandPlaceholder";
import { formatINR } from "@/lib/format";
import { cartStockProblemText, useSyncCartPrices } from "@/hooks/useSyncCartPrices";
import { lineAsSize, lineSize, sizeChoices, useCartSoldOutSetups, useCartVariants, type SizeChoice } from "@/hooks/useCartVariants";
import { NO_SOLD_OUT_SETUP, soldOutTermsFor, takesSoldOutOrders } from "@/lib/soldOutMadeToOrder";
import {
  asStockLine,
  groupCart,
  groupKeyOf,
  groupLimit,
  groupLines,
  groupQuantity,
  replaceGroupLines,
  type CartGroup,
} from "@/lib/cartSplit";
import { MadeToOrderLineNote } from "@/components/MadeToOrderNote";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import type { CartItem } from "@/stores/cartStore";

export function CartDrawer() {
  const { bagOpen: isOpen, setBagOpen: setIsOpen } = useUiStore();
  const navigate = useNavigate();
  const { items, replaceItems, getTotalItems, getTotalPrice } = useCartStore();
  const { data: categories = [] } = useStoreCategories();
  // Today's prices and stock; a sold-out size nobody makes blocks Checkout.
  // Each piece is one row: its pieces from stock and, when the boutique makes
  // the rest to order, those too (lib/cartSplit.ts). + stops at the stock,
  // or at the stock + 10 made to order.
  const { stockProblem, hasStockProblem, limitFor, setGroupQuantity } = useSyncCartPrices(isOpen);
  const groups = groupCart(items);
  // Each piece's sizes, so the customer can change the size here.
  const { data: variantsByProduct } = useCartVariants(
    items.map((i) => i.productId),
    isOpen,
  );
  // Which products make a sold-out size to order, and which are Made to Order.
  const { data: soldOutInfo } = useCartSoldOutSetups(
    items.map((i) => i.productId),
    isOpen,
  );

  // The whole piece (its stock and made-to-order pieces) moves to the new
  // size, split again on that size's stock.
  const changeSize = (group: CartGroup, item: CartItem, size: string, choices: SizeChoice[]) => {
    const choice = choices.find((c) => c.size === size);
    if (!choice || (choice.soldOut && !choice.madeToOrder) || size === lineSize(item)) return;
    const setup = soldOutInfo?.setups.get(item.productId) ?? NO_SOLD_OUT_SETUP;
    // A Made to Order listing: one line, up to 10, no stock.
    const listing = !!soldOutInfo?.listings.has(item.productId);
    // A customised piece keeps its own id; a plain one is keyed by its size.
    const customised = group.key !== item.variantId;
    const newKey = customised ? group.key : choice.variant.id;
    const stockLine = asStockLine(item, group.key);
    const moved = asStockLine({ ...stockLine, ...lineAsSize(stockLine, { ...choice, madeToOrder: false }, setup) }, newKey);
    const base = Number(moved.basePrice ?? moved.price.amount);
    const terms = takesSoldOutOrders(setup) ? soldOutTermsFor(setup, base) : null;
    // A plain piece joins the same size already in the cart.
    const joining = !customised ? groupQuantity(items, newKey) : 0;
    const stock = Math.max(0, choice.variant.stock ?? 0);
    const wanted = group.quantity + joining;
    const quantity =
      listing || terms
        ? Math.min(wanted, groupLimit({ available: stock, takesMadeToOrder: !!terms, listingMadeToOrder: listing }))
        : Math.max(1, Math.min(wanted, stock));
    const lines = groupLines(moved, quantity, { available: stock, terms, listingMadeToOrder: listing });
    const without = joining ? items.filter((i) => groupKeyOf(i) !== newKey) : items;
    replaceItems(replaceGroupLines(without, group.key, lines));
    const made = lines.find((l) => l.soldOutTerms)?.quantity ?? 0;
    toast.success(
      made > 0
        ? `Size changed to ${size} - ${quantity - made > 0 ? `${quantity - made} from stock, ${made} make to order` : "make to order"}. Check the extra charge and delivery time below.`
        : wanted > quantity
          ? `Size changed to ${size}. Only ${quantity} left in this size, so the quantity is now ${quantity}.`
          : joining
            ? `Size changed to ${size} and added to the ${size} already in your cart`
            : `Size changed to ${size}`,
    );
  };

  const totalItems = getTotalItems();
  const totalPrice = getTotalPrice();

  const handleCheckout = () => {
    if (hasStockProblem) return;
    setIsOpen(false);
    navigate("/checkout");
  };

  return (
    <Sheet open={isOpen} onOpenChange={setIsOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={`Cart, ${totalItems} items`}>
          <ShoppingBag className="h-5 w-5" />
          {totalItems > 0 && (
            <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-medium text-primary-foreground">
              {totalItems}
            </span>
          )}
        </Button>
      </SheetTrigger>

      <SheetContent className="flex h-full w-full flex-col gap-0 bg-ivory p-0 sm:max-w-[440px]">
        <SheetHeader className="flex-shrink-0 border-b border-border px-6 py-5 text-left">
          <SheetTitle className="font-serif text-2xl font-normal">
            Your cart {totalItems > 0 && <span className="text-base text-muted-foreground">({totalItems})</span>}
          </SheetTitle>
          <SheetDescription className="sr-only">
            {totalItems === 0 ? "Your cart is empty" : `${totalItems} item${totalItems !== 1 ? "s" : ""} in your cart`}
          </SheetDescription>
        </SheetHeader>

        {items.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
            <div className="mb-6 flex h-20 w-20 items-center justify-center rounded-full border border-gold/40">
              <ShoppingBag className="h-8 w-8 text-gold" />
            </div>
            <p className="font-serif text-2xl">Your cart is empty</p>
            <p className="mt-2 text-sm text-muted-foreground">Discover pieces from India's finest boutiques.</p>
            <div className="mt-7 flex flex-wrap justify-center gap-2">
              {categories.slice(0, 4).map((c) => (
                <Link
                  key={c.id}
                  to={`/category/${c.slug}`}
                  onClick={() => setIsOpen(false)}
                  className="border border-foreground/15 px-4 py-2 text-xs uppercase tracking-[0.15em] hover:border-primary hover:text-primary"
                >
                  {c.name}
                </Link>
              ))}
            </div>
            <Button className="mt-8 h-12 rounded-none px-10 text-xs uppercase tracking-[0.2em]" onClick={() => { setIsOpen(false); navigate("/category/all"); }}>
              Start shopping
            </Button>
          </div>
        ) : (
          <>
            <div className="min-h-0 flex-1 overflow-y-auto px-6">
              <ul className="divide-y divide-border">
                {groups.map((group) => {
                  // The piece's line from stock (or its made-to-order line, when none is in stock).
                  const item = group.lines.find((l) => !l.soldOutTerms) ?? group.lines[0];
                  const choices = sizeChoices(
                    item,
                    variantsByProduct?.get(item.productId),
                    soldOutInfo?.setups.get(item.productId),
                    soldOutInfo?.listings.has(item.productId),
                  );
                  const limit = limitFor(item);
                  const atLimit = limit != null && group.quantity >= limit.max;
                  const problem = group.lines.map(stockProblem).find((p) => p) ?? null;
                  const groupTotal = group.lines.reduce((s, l) => s + parseFloat(l.price.amount) * l.quantity, 0);
                  return (
                  <li key={group.key} className="flex gap-4 py-5">
                    <Link
                      to={`/product/${item.productId}`}
                      onClick={() => setIsOpen(false)}
                      className="relative aspect-[3/4] w-24 flex-shrink-0 overflow-hidden bg-background"
                    >
                      <SmartImage
                        src={item.productImage}
                        alt={item.productName}
                        width={240}
                        className="absolute inset-0 h-full w-full object-cover"
                        fallback={<BrandPlaceholder />}
                      />
                    </Link>
                    <div className="flex min-w-0 flex-1 flex-col">
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          to={`/product/${item.productId}`}
                          onClick={() => setIsOpen(false)}
                          className="line-clamp-2 text-[15px] leading-snug hover:text-primary"
                        >
                          {item.productName}
                        </Link>
                        <button
                          type="button"
                          onClick={() => setGroupQuantity(group.key, 0)}
                          className="-mr-1 p-1 text-muted-foreground hover:text-destructive"
                          aria-label={`Remove ${item.productName}`}
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                      {/* Size (changeable when the piece comes in other sizes
                          in this colour), colour if any, customisation Yes /
                          No and the boutique's SKU. */}
                      {choices && (
                        <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
                          <span>Size</span>
                          <Select value={lineSize(item) ?? undefined} onValueChange={(size) => changeSize(group, item, size, choices)}>
                            <SelectTrigger
                              className="h-8 w-auto min-w-[5.5rem] gap-2 rounded-none border-foreground/20 bg-background px-2.5 text-xs text-foreground"
                              aria-label={`Size of ${item.productName}`}
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="rounded-none">
                              {choices.map((c) => (
                                <SelectItem
                                  key={c.size}
                                  value={c.size}
                                  disabled={c.soldOut && !c.madeToOrder && c.size !== lineSize(item)}
                                  className="text-xs"
                                >
                                  {c.size}
                                  {c.madeToOrder ? " (make to order)" : c.soldOut ? " (sold out)" : ""}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      )}
                      <p className="mt-1 text-xs text-muted-foreground">
                        {[
                          ...item.selectedOptions
                            .filter((o) => !(choices && o.name.toLowerCase() === "size"))
                            .map((o) => `${o.name}: ${o.value}`),
                          `Customisation: ${item.customisation ? "Yes" : "No"}`,
                          ...(item.sku ? [`SKU: ${item.sku}`] : []),
                        ].join(" · ")}
                      </p>
                      {group.terms && group.madeToOrder > 0 && (
                        <MadeToOrderLineNote
                          terms={group.terms}
                          fromStock={group.fromStock}
                          madeToOrder={group.madeToOrder}
                          className="mt-1"
                        />
                      )}
                      {problem && (
                        <p className="mt-1 text-xs font-medium text-destructive" role="alert">
                          {cartStockProblemText(item, problem)}
                        </p>
                      )}
                      {item.customisation && (
                        <p className="mt-1 text-xs text-muted-foreground">
                          <span className="mr-1 bg-gold/15 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-foreground">Customised</span>
                          {customisationSummary(item.customisation)} ·{" "}
                          {chargeLabel(customisationPrice(item.customisation), item.customisation.pct)}
                        </p>
                      )}
                      <div className="mt-auto flex items-center justify-between pt-3">
                        <div className="flex items-center border border-foreground/15">
                          <button
                            type="button"
                            className="flex h-8 w-8 items-center justify-center hover:bg-background"
                            onClick={() => setGroupQuantity(group.key, group.quantity - 1)}
                            aria-label="Decrease quantity"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="w-8 text-center text-sm">{group.quantity}</span>
                          <button
                            type="button"
                            className="flex h-8 w-8 items-center justify-center hover:bg-background disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent"
                            onClick={() => setGroupQuantity(group.key, group.quantity + 1)}
                            disabled={atLimit}
                            aria-label="Increase quantity"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                        <span className="text-[15px] font-medium">{formatINR(groupTotal)}</span>
                      </div>
                      {/* Why + stopped: the stock, or the stock + 10 made to order. */}
                      {atLimit && !problem && limit.max > 0 && (
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          {limit.stockOnly ? `Only ${limit.max} in stock` : `That's the most you can order: ${limit.max}`}
                        </p>
                      )}
                    </div>
                  </li>
                  );
                })}
              </ul>
            </div>

            <div className="flex-shrink-0 space-y-4 border-t border-border bg-background/60 px-6 py-5">
              <div className="flex items-baseline justify-between">
                <span className="text-sm uppercase tracking-[0.15em] text-muted-foreground">Subtotal</span>
                <span className="font-serif text-2xl">{formatINR(totalPrice)}</span>
              </div>
              <CartShippingEstimate items={items} />
              {hasStockProblem && (
                <p className="text-xs text-destructive">A piece in your cart is sold out - change it or remove it to check out.</p>
              )}
              <Button
                onClick={handleCheckout}
                disabled={hasStockProblem}
                className="h-12 w-full rounded-none text-xs uppercase tracking-[0.2em]"
                size="lg"
              >
                <Lock className="mr-2 h-3.5 w-3.5" /> Checkout securely
              </Button>
              <div className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
                <ShieldCheck className="h-3.5 w-3.5 text-gold" /> Every piece is quality-checked before it ships
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="mx-auto flex items-center gap-1.5 text-xs uppercase tracking-[0.18em] text-muted-foreground hover:text-foreground"
              >
                Continue shopping <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
