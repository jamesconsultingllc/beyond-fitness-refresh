import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import { ArrowLeft, Copy, ExternalLink, Loader2, Truck } from "lucide-react";
import { toast } from "sonner";
import { Field, fieldClass } from "../../../components/admin/form";
import {
  formatOrderDate,
  ORDERS_QUERY_KEY,
  OrderStatusBadge,
} from "../../../components/admin/order-bits";
import { fetchOrder, orderAction } from "../../../lib/admin-api";
import {
  addressLines,
  CARRIERS,
  type Carrier,
  type OrderDetail,
} from "../../../lib/admin-orders-core";
import { formatMoney } from "@bpf/shared/money";
import { cn } from "@bpf/shared/utils";

export const Route = createFileRoute("/admin/orders/$id")({
  component: OrderPage,
});

function OrderPage() {
  const { id } = Route.useParams();
  const { data, error, isPending, refetch } = useQuery({
    queryKey: [...ORDERS_QUERY_KEY, "detail", id],
    queryFn: () => fetchOrder(id),
  });

  return (
    <div className="max-w-3xl pb-16">
      <Link
        to="/admin/orders"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden="true" /> Orders
      </Link>
      {isPending ? (
        <p role="status" className="mt-6 flex items-center gap-2 text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Loading order…
        </p>
      ) : error ? (
        <div role="alert" className="mt-6 rounded-lg border border-destructive/40 p-4">
          <p className="text-destructive">{error.message}</p>
          <button
            type="button"
            onClick={() => void refetch()}
            className="btn-outline mt-3 !px-3 !py-2 text-sm"
          >
            Try again
          </button>
        </div>
      ) : (
        <OrderView order={data.order} />
      )}
    </div>
  );
}

function OrderView({ order }: { order: OrderDetail }) {
  const money = (cents: number) => formatMoney(cents, order.currency);
  const dashboard = order.paymentIntentId
    ? `https://dashboard.stripe.com/${order.livemode ? "" : "test/"}payments/${order.paymentIntentId}`
    : null;

  return (
    <>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <h1 className="text-4xl font-bold uppercase">Order #{order.ref}</h1>
        <OrderStatusBadge status={order.status} />
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        {formatOrderDate(order.createdAt)}
        {dashboard && (
          <>
            {" · "}
            <a
              href={dashboard}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-copper hover:underline"
            >
              View payment in Stripe <ExternalLink className="size-3.5" aria-hidden="true" />
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          </>
        )}
      </p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <section className="rounded-xl border border-border bg-card p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Ship to
          </h2>
          {order.shipTo ? <ShipTo lines={addressLines(order.shipTo)} /> : <p>No address.</p>}
        </section>
        <section className="rounded-xl border border-border bg-card p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Customer
          </h2>
          <p className="mt-2 font-semibold">{order.customerName ?? "—"}</p>
          {order.email && (
            <a href={`mailto:${order.email}`} className="block text-copper hover:underline">
              {order.email}
            </a>
          )}
          {order.phone && <p className="text-muted-foreground">{order.phone}</p>}
        </section>
      </div>

      <section className="mt-4 rounded-xl border border-border bg-card">
        <h2 className="px-5 pt-5 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          Items
        </h2>
        <ul className="mt-2 divide-y divide-border">
          {order.items.map((item, i) => (
            <li key={i} className="flex items-baseline gap-4 px-5 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{item.name}</p>
                <p className="text-sm text-muted-foreground">
                  {[item.color, item.size && `Size ${item.size}`].filter(Boolean).join(" · ") ||
                    " "}
                </p>
              </div>
              <span className="text-sm text-muted-foreground tabular-nums">
                {item.quantity} × {item.unitAmount !== null ? money(item.unitAmount) : "—"}
              </span>
              <span className="w-24 text-right font-semibold tabular-nums">
                {money(item.amountTotal)}
              </span>
            </li>
          ))}
        </ul>
        <dl className="space-y-1 border-t border-border px-5 py-4 text-sm">
          <Total label="Subtotal" value={money(order.subtotal)} />
          {order.discount > 0 && <Total label="Discount" value={`−${money(order.discount)}`} />}
          <Total label="Shipping" value={money(order.shipping)} />
          {order.tax > 0 && <Total label="Tax" value={money(order.tax)} />}
          <Total label="Total" value={money(order.total)} strong />
          {order.refunded > 0 && <Total label="Refunded" value={`−${money(order.refunded)}`} />}
        </dl>
      </section>

      <Shipping order={order} />
    </>
  );
}

function Total({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cn("flex justify-between", strong && "text-base font-bold")}>
      <dt className={strong ? undefined : "text-muted-foreground"}>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}

function ShipTo({ lines }: { lines: string[] }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      toast.success("Address copied");
    } catch {
      toast.error("Couldn't copy. Select the address and copy it instead.");
    }
  };
  return (
    <>
      <address className="mt-2 not-italic">
        {lines.map((l, i) => (
          <span key={i} className={cn("block", i === 0 && "font-semibold")}>
            {l}
          </span>
        ))}
      </address>
      <button
        type="button"
        onClick={() => void copy()}
        className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-copper"
      >
        <Copy className="size-4" aria-hidden="true" /> Copy address
      </button>
    </>
  );
}

function Shipping({ order }: { order: OrderDetail }) {
  const queryClient = useQueryClient();
  const ids = { carrier: useId(), tracking: useId() };
  const [carrier, setCarrier] = useState<Carrier>("USPS");
  const [tracking, setTracking] = useState("");
  const [saving, setSaving] = useState(false);
  // After marking shipped (or undoing), move focus to the section that replaced the form.
  const heading = useRef<HTMLHeadingElement>(null);
  const focusNext = useRef(false);
  useEffect(() => {
    if (focusNext.current) {
      focusNext.current = false;
      heading.current?.focus();
    }
  });
  const trackingInvalid = tracking.trim() !== "" && !/^[A-Za-z0-9 -]{4,40}$/.test(tracking.trim());

  const save = async (action: Parameters<typeof orderAction>[0], message: string) => {
    setSaving(true);
    try {
      const { order: updated } = await orderAction(action);
      queryClient.setQueryData([...ORDERS_QUERY_KEY, "detail", order.id], { order: updated });
      await queryClient.invalidateQueries({
        queryKey: ORDERS_QUERY_KEY,
        predicate: (q) => q.queryKey[2] !== "detail",
      });
      focusNext.current = true;
      toast.success(message);
      setTracking("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "That didn't save. Try again.");
    } finally {
      setSaving(false);
    }
  };

  if (order.status === "refunded") {
    return (
      <p className="mt-4 rounded-xl border border-border p-5 text-muted-foreground">
        This order was refunded, so there&apos;s nothing to ship.
      </p>
    );
  }

  if (order.shipment) {
    const s = order.shipment;
    return (
      <section className="mt-4 rounded-xl border border-emerald-400/40 bg-card p-5">
        <h2
          ref={heading}
          tabIndex={-1}
          className="flex items-center gap-2 text-xl font-bold uppercase focus:outline-none"
        >
          <Truck className="size-5" aria-hidden="true" /> Shipped
        </h2>
        <p className="mt-2">
          {s.carrier}
          {s.trackingNumber && (
            <>
              {" · "}
              {s.trackingUrl ? (
                <a
                  href={s.trackingUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-copper hover:underline"
                >
                  {s.trackingNumber}
                  <span className="sr-only"> (track on {s.carrier}, opens in a new tab)</span>
                </a>
              ) : (
                s.trackingNumber
              )}
            </>
          )}
        </p>
        <p className="text-sm text-muted-foreground">
          {s.shippedAt ? formatOrderDate(s.shippedAt) : ""}
          {s.shippedBy ? ` by ${s.shippedBy}` : ""}
        </p>
        <button
          type="button"
          disabled={saving}
          onClick={() => {
            if (window.confirm("Mark this order as not shipped?"))
              void save(
                { action: "markUnshipped", sessionId: order.id },
                "Order moved back to To ship",
              );
          }}
          className="mt-3 text-sm text-muted-foreground hover:text-foreground disabled:opacity-60"
        >
          Undo: mark as not shipped
        </button>
      </section>
    );
  }

  return (
    <section className="mt-4 rounded-xl border border-copper/50 bg-card p-5">
      <h2 ref={heading} tabIndex={-1} className="text-xl font-bold uppercase focus:outline-none">
        Mark as shipped
      </h2>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <Field label="Carrier" htmlFor={ids.carrier}>
          <select
            id={ids.carrier}
            value={carrier}
            onChange={(e) => setCarrier(e.target.value as Carrier)}
            className={cn(fieldClass, "h-10 w-32")}
          >
            {CARRIERS.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
        <Field
          label="Tracking number (optional)"
          htmlFor={ids.tracking}
          error={trackingInvalid ? "Letters, digits and spaces only (4–40)" : undefined}
        >
          <input
            id={ids.tracking}
            value={tracking}
            onChange={(e) => setTracking(e.target.value)}
            maxLength={40}
            aria-invalid={trackingInvalid}
            className={cn(fieldClass, "h-10 w-64")}
          />
        </Field>
        <button
          type="button"
          disabled={saving || trackingInvalid}
          onClick={() =>
            void save(
              {
                action: "markShipped",
                sessionId: order.id,
                carrier,
                trackingNumber: tracking.trim(),
              },
              "Marked as shipped",
            )
          }
          className="btn-copper !px-4 !py-2 text-sm disabled:opacity-60"
        >
          {saving ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : "Mark shipped"}
        </button>
      </div>
    </section>
  );
}
