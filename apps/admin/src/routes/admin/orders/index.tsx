import { createFileRoute, Link } from "@tanstack/react-router";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useId, useMemo, useState } from "react";
import { ChevronRight, Loader2, Search } from "lucide-react";
import { fetchOrders } from "../../../lib/admin-api";
import type { OrderListItem, OrderView } from "../../../lib/admin-orders-core";
import {
  formatOrderDate,
  ORDERS_QUERY_KEY,
  OrderStatusBadge,
} from "../../../components/admin/order-bits";
import { formatMoney } from "@bpf/shared/money";
import { cn } from "@bpf/shared/utils";

export const Route = createFileRoute("/admin/orders/")({
  component: OrdersPage,
});

const VIEWS: { id: OrderView; label: string }[] = [
  { id: "toship", label: "To ship" },
  { id: "shipped", label: "Shipped" },
  { id: "all", label: "All" },
];

function OrdersPage() {
  const searchId = useId();
  const [view, setView] = useState<OrderView>("toship");
  const [query, setQuery] = useState("");
  const { data, error, isPending, fetchNextPage, hasNextPage, isFetchingNextPage, refetch } =
    useInfiniteQuery({
      queryKey: [...ORDERS_QUERY_KEY, view],
      queryFn: ({ pageParam }) => fetchOrders(view, pageParam),
      initialPageParam: undefined as string | undefined,
      getNextPageParam: (last) => last.nextCursor ?? undefined,
    });

  const orders = useMemo(() => data?.pages.flatMap((p) => p.orders) ?? [], [data]);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter((o) =>
      `${o.customerName ?? ""} ${o.email ?? ""} ${o.ref}`.toLowerCase().includes(q),
    );
  }, [orders, query]);

  return (
    <div>
      <h1 className="text-4xl font-bold uppercase">Orders</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Paid orders from the shop. Mark them shipped once they&apos;re on their way.
      </p>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <div
          role="group"
          aria-label="Show orders"
          className="flex gap-1 rounded-lg bg-muted/40 p-1"
        >
          {VIEWS.map((v) => (
            <button
              key={v.id}
              type="button"
              aria-pressed={view === v.id}
              onClick={() => setView(v.id)}
              className={cn(
                "rounded-md px-3 py-1.5 text-sm font-semibold",
                view === v.id
                  ? "bg-accent text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {v.label}
            </button>
          ))}
        </div>
        <label htmlFor={searchId} className="relative ml-auto min-w-56 flex-1 sm:flex-none">
          <span className="sr-only">Search orders</span>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            id={searchId}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Name, email or order #"
            className="h-10 w-full rounded-md border border-border bg-background pl-9 pr-3 text-sm"
          />
        </label>
      </div>

      <div className="mt-4">
        {isPending ? (
          <p role="status" className="flex items-center gap-2 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Loading orders…
          </p>
        ) : error ? (
          <div role="alert" className="rounded-lg border border-destructive/40 p-4">
            <p className="text-destructive">{error.message}</p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="btn-outline mt-3 !px-3 !py-2 text-sm"
            >
              Try again
            </button>
          </div>
        ) : visible.length === 0 ? (
          <p className="rounded-lg border border-border p-6 text-center text-muted-foreground">
            {query
              ? "No loaded orders match that search."
              : view === "toship"
                ? "Nothing to ship right now."
                : "No orders yet."}
          </p>
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border bg-card">
            {visible.map((o) => (
              <OrderRow key={o.id} order={o} />
            ))}
          </ul>
        )}
        {hasNextPage && (
          <button
            type="button"
            onClick={() => void fetchNextPage()}
            disabled={isFetchingNextPage}
            className="btn-outline mt-4 !px-4 !py-2 text-sm disabled:opacity-60"
          >
            {isFetchingNextPage ? "Loading…" : "Load more"}
          </button>
        )}
      </div>
    </div>
  );
}

function OrderRow({ order }: { order: OrderListItem }) {
  return (
    <li>
      <Link
        to="/admin/orders/$id"
        params={{ id: order.id }}
        className="flex items-center gap-4 px-4 py-3 hover:bg-accent/40"
      >
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">
            {order.customerName ?? order.email ?? "Customer"}{" "}
            <span className="text-sm font-normal text-muted-foreground">#{order.ref}</span>
          </p>
          <p className="truncate text-sm text-muted-foreground">
            {formatOrderDate(order.createdAt)}
            {order.email && order.customerName ? ` · ${order.email}` : ""}
          </p>
        </div>
        <span className="font-semibold tabular-nums">
          {formatMoney(order.total, order.currency)}
        </span>
        <OrderStatusBadge status={order.status} />
        <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
      </Link>
    </li>
  );
}
