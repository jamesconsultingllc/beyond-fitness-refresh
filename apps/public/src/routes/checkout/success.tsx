import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { CheckCircle2, Clock, XCircle } from "lucide-react";
import { Skeleton } from "@bpf/ui/ui/skeleton";
import { useCart } from "../../lib/cart";
import { formatMoney, getOrderSummary, type OrderSummary } from "../../lib/checkout";

export const Route = createFileRoute("/checkout/success")({
  validateSearch: (search: Record<string, unknown>): { session_id?: string | undefined } => {
    const id = search["session_id"];
    return { session_id: typeof id === "string" && id ? id : undefined };
  },
  head: () => ({
    meta: [
      { title: "Order confirmation | Beyond Physical Fitness" },
      { name: "description", content: "Your Beyond Physical Fitness order confirmation." },
      { property: "og:title", content: "Order confirmation | Beyond Physical Fitness" },
      { property: "og:description", content: "Your Beyond Physical Fitness order confirmation." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CheckoutSuccess,
});

function CheckoutSuccess() {
  const { session_id } = Route.useSearch();
  const { clear } = useCart();
  const { data, isPending } = useQuery({
    queryKey: ["order-summary", session_id],
    queryFn: () => getOrderSummary(session_id!),
    enabled: Boolean(session_id),
    staleTime: Infinity,
    retry: 1,
  });

  const status = data?.status;
  useEffect(() => {
    if (status === "paid" || status === "processing") clear();
  }, [status, clear]);

  const loading = Boolean(session_id) && isPending;

  return (
    <section className="mx-auto max-w-2xl px-4 py-16 sm:px-6 md:py-24">
      <div aria-live="polite" aria-busy={loading}>
        {loading ? <ReceiptSkeleton /> : data ? <OrderView order={data} /> : <GenericThanks />}
      </div>
    </section>
  );
}

function GenericThanks() {
  return (
    <div className="text-center">
      <CheckCircle2 className="mx-auto size-14 text-copper" aria-hidden="true" />
      <h1 className="mt-4 text-5xl font-bold uppercase">Thanks for your order!</h1>
      <p className="mt-4 text-lg text-muted-foreground">Check your email for your receipt.</p>
      <Link to="/shop" className="btn-copper mt-8">
        Continue shopping
      </Link>
    </div>
  );
}

function OrderView({ order }: { order: OrderSummary }) {
  const { setOpen } = useCart();

  if (order.status === "not_paid") {
    return (
      <div className="text-center">
        <XCircle className="mx-auto size-14 text-destructive" aria-hidden="true" />
        <h1 className="mt-4 text-5xl font-bold uppercase">Payment not completed</h1>
        <p className="mt-4 text-lg text-muted-foreground">
          Your payment wasn't completed. Your cart is still saved.
        </p>
        <button type="button" onClick={() => setOpen(true)} className="btn-copper mt-8">
          Return to cart
        </button>
      </div>
    );
  }

  const firstName = order.customerName?.trim().split(/\s+/)[0];
  const money = (cents: number) => formatMoney(cents, order.currency);
  const date = new Date(order.createdAt).toLocaleDateString("en-US", { dateStyle: "long" });
  const place = [order.shipTo?.city, order.shipTo?.state].filter(Boolean).join(", ");

  return (
    <div>
      <div className="text-center">
        {order.status === "paid" ? (
          <CheckCircle2 className="mx-auto size-14 text-copper" aria-hidden="true" />
        ) : (
          <Clock className="mx-auto size-14 text-copper" aria-hidden="true" />
        )}
        <h1 className="mt-4 text-5xl font-bold uppercase">
          {firstName ? `Thanks, ${firstName}!` : "Thanks for your order!"}
        </h1>
        {order.status === "processing" && (
          <p className="mt-4 text-lg text-muted-foreground">
            Your order is placed and payment is processing — we'll email you once it's confirmed.
          </p>
        )}
        <p className="mt-3 text-muted-foreground">
          Order <span className="font-semibold text-foreground">#{order.orderRef}</span> · {date}
        </p>
      </div>

      <div className="mt-10 rounded-xl border border-border bg-card p-6 print:border-0 print:p-0">
        <h2 className="text-2xl font-bold uppercase">Order summary</h2>
        <ul className="mt-4 divide-y divide-border">
          {order.items.map((item, i) => (
            <li key={i} className="flex justify-between gap-4 py-3">
              <div>
                <p className="font-semibold">{item.name}</p>
                <p className="text-sm text-muted-foreground">
                  {item.variant ? `Size ${item.variant} · ` : ""}Qty {item.quantity}
                </p>
              </div>
              <p className="font-semibold">{money(item.amountTotal)}</p>
            </li>
          ))}
        </ul>
        <dl className="mt-4 space-y-2 border-t border-border pt-4">
          <Row label="Subtotal" value={money(order.subtotal)} />
          <Row label="Shipping" value={money(order.shipping)} />
          <Row label="Tax" value={money(order.tax)} />
          {order.discount > 0 && <Row label="Discount" value={`−${money(order.discount)}`} />}
          <div className="flex justify-between border-t border-border pt-3 text-lg font-bold">
            <dt>Total</dt>
            <dd>{money(order.total)}</dd>
          </div>
        </dl>
      </div>

      <div className="mt-6 space-y-1 text-center text-muted-foreground">
        {order.email && (
          <p>
            Receipt sent to <span className="font-semibold text-foreground">{order.email}</span>
          </p>
        )}
        {place && (
          <p>
            Shipping to <span className="font-semibold text-foreground">{place}</span>
          </p>
        )}
      </div>
      <div className="mt-8 text-center print:hidden">
        <Link to="/shop" className="btn-copper">
          Continue shopping
        </Link>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between text-muted-foreground">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function ReceiptSkeleton() {
  return (
    <div className="flex flex-col items-center gap-4" aria-label="Loading your order">
      <Skeleton className="size-14 rounded-full" />
      <Skeleton className="h-12 w-3/4" />
      <Skeleton className="h-5 w-1/2" />
      <Skeleton className="mt-6 h-64 w-full rounded-xl" />
    </div>
  );
}
