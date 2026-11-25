import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Loader2, ShoppingCart, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { QuantityStepper } from "@/components/QuantityStepper";
import { ProductImage } from "@/components/ProductImage";
import { useCart } from "@/lib/cart";
import { productLabel } from "@/lib/catalog-core";
import { formatMoney, startCheckout } from "@/lib/checkout";

/** Header button that opens the cart. Shows the item count once the cart has loaded. */
export function CartButton() {
  const { count, setOpen } = useCart();
  return (
    <button
      type="button"
      onClick={() => setOpen(true)}
      className="relative inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-border transition-colors hover:border-copper"
      aria-label={`Cart, ${count} ${count === 1 ? "item" : "items"}`}
    >
      <ShoppingCart className="size-5" aria-hidden="true" />
      {count > 0 && (
        <span
          aria-hidden="true"
          className="absolute -right-2 -top-2 inline-flex min-w-5 items-center justify-center rounded-full bg-copper px-1.5 text-xs font-bold text-primary-foreground"
        >
          {count}
        </span>
      )}
    </button>
  );
}

export function CartDrawer() {
  const { lines, resolve, count, subtotal, isOpen, setOpen, setQuantity, remove } = useCart();
  const [pending, setPending] = useState(false);

  async function checkout() {
    setPending(true);
    try {
      const { url } = await startCheckout(
        lines.map(({ priceId, quantity }) => ({ priceId, quantity })),
      );
      window.location.href = url;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Checkout failed. Please try again.");
      setPending(false);
    }
  }

  return (
    <>
      {/* Announces cart changes to screen readers without moving focus. */}
      <p className="sr-only" aria-live="polite">
        {count > 0 ? `${count} ${count === 1 ? "item" : "items"} in cart` : ""}
      </p>
      <Sheet open={isOpen} onOpenChange={setOpen}>
        <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-md">
          <SheetHeader className="border-b border-border p-6 text-left">
            <SheetTitle className="font-display text-3xl font-bold uppercase">Your cart</SheetTitle>
            <SheetDescription>
              {count === 0 ? "Your cart is empty." : `${count} ${count === 1 ? "item" : "items"}`}
            </SheetDescription>
          </SheetHeader>

          {lines.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
              <ShoppingCart className="size-12 text-muted-foreground" aria-hidden="true" />
              <p className="text-muted-foreground">Nothing here yet.</p>
              <Link to="/shop" className="btn-copper" onClick={() => setOpen(false)}>
                Browse the shop
              </Link>
            </div>
          ) : (
            <>
              <ul
                className="flex-1 divide-y divide-border overflow-y-auto px-6"
                aria-label="Cart items"
              >
                {lines.map((line) => {
                  const r = resolve(line);
                  if (!r) return null;
                  const label = r.variant
                    ? `${productLabel(r.product)}, size ${r.variant.label}`
                    : productLabel(r.product);
                  return (
                    <li key={line.priceId} className="flex gap-4 py-5">
                      <ProductImage
                        src={r.product.image}
                        alt=""
                        className="size-20 shrink-0 rounded-md"
                      />
                      <div className="flex flex-1 flex-col gap-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-semibold">{r.product.name}</p>
                            {r.product.color && (
                              <p className="text-sm text-muted-foreground">{r.product.color}</p>
                            )}
                            {r.variant && (
                              <p className="text-sm text-muted-foreground">
                                Size {r.variant.label}
                              </p>
                            )}
                          </div>
                          <p className="font-semibold">
                            {formatMoney(r.unitPrice * line.quantity)}
                          </p>
                        </div>
                        <div className="flex items-center justify-between">
                          <QuantityStepper
                            value={line.quantity}
                            onChange={(q) => setQuantity(line.priceId, q)}
                            label={label}
                          />
                          <button
                            type="button"
                            onClick={() => remove(line.priceId)}
                            className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-destructive"
                            aria-label={`Remove ${label} from cart`}
                          >
                            <Trash2 className="size-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <div className="border-t border-border p-6">
                <div className="flex items-center justify-between text-lg font-bold">
                  <span>Subtotal</span>
                  <span>{formatMoney(subtotal)}</span>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  Shipping and tax calculated at checkout.
                </p>
                <button
                  type="button"
                  onClick={checkout}
                  disabled={pending}
                  className="btn-copper mt-5 w-full justify-center disabled:opacity-60"
                >
                  {pending ? (
                    <>
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Starting
                      checkout…
                    </>
                  ) : (
                    "Checkout"
                  )}
                </button>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
