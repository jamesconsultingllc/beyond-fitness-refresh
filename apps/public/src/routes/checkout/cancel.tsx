import { createFileRoute, Link } from "@tanstack/react-router";
import { useCart } from "../../lib/cart";

export const Route = createFileRoute("/checkout/cancel")({
  head: () => ({
    meta: [
      { title: "Checkout canceled | Beyond Physical Fitness" },
      { name: "description", content: "Your checkout was canceled. Your cart is saved." },
      { property: "og:title", content: "Checkout canceled | Beyond Physical Fitness" },
      { property: "og:description", content: "Your checkout was canceled. Your cart is saved." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CheckoutCancel,
});

function CheckoutCancel() {
  const { setOpen, count } = useCart();
  return (
    <section className="mx-auto max-w-2xl px-4 py-16 text-center sm:px-6 md:py-24">
      <h1 className="text-5xl font-bold uppercase">Checkout canceled</h1>
      <p className="mt-4 text-lg text-muted-foreground">
        No payment was taken. Your cart is saved whenever you're ready.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        {count > 0 && (
          <button type="button" onClick={() => setOpen(true)} className="btn-copper">
            Return to cart
          </button>
        )}
        <Link to="/shop" className="btn-outline">
          Back to shop
        </Link>
      </div>
    </section>
  );
}
