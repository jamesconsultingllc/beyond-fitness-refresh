/** Small pieces shared by the admin Orders pages. */
import type { OrderStatus } from "../../lib/admin-orders-core";
import { cn } from "@bpf/shared/utils";

export const ORDERS_QUERY_KEY = ["admin", "orders"] as const;

export const ORDER_STATUS: Record<OrderStatus, { label: string; className: string }> = {
  to_ship: { label: "To ship", className: "bg-amber-400/15 text-amber-300" },
  shipped: { label: "Shipped", className: "bg-emerald-400/15 text-emerald-300" },
  refunded: { label: "Refunded", className: "bg-muted text-muted-foreground" },
  partly_refunded: { label: "Partly refunded", className: "bg-destructive/15 text-destructive" },
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const s = ORDER_STATUS[status];
  return (
    <span className={cn("rounded-full px-2.5 py-1 text-xs font-bold uppercase", s.className)}>
      {s.label}
    </span>
  );
}

const dateFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});
export const formatOrderDate = (iso: string) => dateFormat.format(new Date(iso));
