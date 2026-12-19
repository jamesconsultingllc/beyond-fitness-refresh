/**
 * Admin Orders (milestone 5): pure mapping and validation, shared by the server and the pages.
 * Orders are paid Stripe Checkout Sessions. Shipping status lives in the PaymentIntent's
 * metadata, because a completed Checkout Session can't be updated:
 * `fulfillment_status` (the webhook sets `ready_to_ship`; the admin sets `shipped`), plus
 * `carrier`, `tracking_number`, `shipped_at` and `shipped_by`.
 */
import type Stripe from "stripe";
import { z } from "zod";
import { FULFILLMENT_KEY } from "@bpf/shared/stripe-webhook";

export const SHIPPED = "shipped";
export const CARRIERS = ["USPS", "UPS", "FedEx", "Other"] as const;
export type Carrier = (typeof CARRIERS)[number];

export type OrderView = "toship" | "shipped" | "all";
export type OrderStatus = "to_ship" | "shipped" | "refunded" | "partly_refunded";

export type OrderListItem = {
  id: string;
  ref: string;
  createdAt: string;
  customerName: string | null;
  email: string | null;
  total: number;
  currency: string;
  status: OrderStatus;
  shipped: boolean;
};

export type OrderAddress = {
  name: string | null;
  line1: string | null;
  line2: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  country: string | null;
};

export type OrderLine = {
  name: string;
  color: string | null;
  size: string | null;
  quantity: number;
  unitAmount: number | null;
  amountTotal: number;
};

export type OrderShipment = {
  carrier: string;
  trackingNumber: string;
  trackingUrl: string | null;
  shippedAt: string | null;
  shippedBy: string | null;
};

export type OrderDetail = OrderListItem & {
  phone: string | null;
  shipTo: OrderAddress | null;
  items: OrderLine[];
  subtotal: number;
  shipping: number;
  tax: number;
  discount: number;
  refunded: number;
  paymentIntentId: string | null;
  shipment: OrderShipment | null;
  livemode: boolean;
};

const idOf = (ref: string | { id: string } | null | undefined) =>
  typeof ref === "string" ? ref : (ref?.id ?? null);

/** The expanded PaymentIntent (list and detail both expand it), or null. */
function paymentIntentOf(session: Stripe.Checkout.Session): Stripe.PaymentIntent | null {
  const pi = session.payment_intent;
  return pi && typeof pi === "object" ? pi : null;
}

function refundedAmount(pi: Stripe.PaymentIntent | null): number {
  const charge = pi?.latest_charge;
  return charge && typeof charge === "object" ? (charge.amount_refunded ?? 0) : 0;
}

/** Only paid sessions are orders. */
export const isOrder = (s: Stripe.Checkout.Session) =>
  s.status === "complete" && s.payment_status === "paid";

export function mapOrderListItem(session: Stripe.Checkout.Session): OrderListItem {
  const pi = paymentIntentOf(session);
  const shipped = pi?.metadata?.[FULFILLMENT_KEY] === SHIPPED;
  const total = session.amount_total ?? 0;
  const refunded = refundedAmount(pi);
  const status: OrderStatus =
    refunded > 0 && refunded >= total
      ? "refunded"
      : refunded > 0
        ? "partly_refunded"
        : shipped
          ? "shipped"
          : "to_ship";
  return {
    id: session.id,
    ref: (idOf(session.payment_intent) ?? session.id).slice(-8).toUpperCase(),
    createdAt: new Date(session.created * 1000).toISOString(),
    customerName:
      session.customer_details?.name ??
      session.collected_information?.shipping_details?.name ??
      null,
    email: session.customer_details?.email ?? null,
    total,
    currency: session.currency ?? "usd",
    status,
    shipped,
  };
}

/** Which list tab an order belongs in. Fully refunded orders only show under All. */
export function inView(order: OrderListItem, view: OrderView): boolean {
  if (view === "all") return true;
  if (view === "shipped") return order.shipped;
  return !order.shipped && order.status !== "refunded";
}

export function trackingUrl(carrier: string, tracking: string): string | null {
  const n = encodeURIComponent(tracking.replace(/\s+/g, ""));
  switch (carrier) {
    case "USPS":
      return `https://tools.usps.com/go/TrackConfirmAction?tLabels=${n}`;
    case "UPS":
      return `https://www.ups.com/track?tracknum=${n}`;
    case "FedEx":
      return `https://www.fedex.com/fedextrack/?trknbr=${n}`;
    default:
      return null;
  }
}

function addressOf(session: Stripe.Checkout.Session): OrderAddress | null {
  const shipping =
    session.collected_information?.shipping_details ??
    // Older API versions put it here.
    (session as { shipping_details?: Stripe.Checkout.Session.CollectedInformation.ShippingDetails })
      .shipping_details ??
    null;
  const address = shipping?.address ?? session.customer_details?.address ?? null;
  if (!address) return null;
  return {
    name: shipping?.name ?? session.customer_details?.name ?? null,
    line1: address.line1 ?? null,
    line2: address.line2 ?? null,
    city: address.city ?? null,
    state: address.state ?? null,
    postalCode: address.postal_code ?? null,
    country: address.country ?? null,
  };
}

/** Address as printable lines (for display and the copy button). */
export function addressLines(a: OrderAddress): string[] {
  const cityLine = [a.city, [a.state, a.postalCode].filter(Boolean).join(" ")]
    .filter(Boolean)
    .join(", ");
  return [
    a.name,
    a.line1,
    a.line2,
    cityLine,
    a.country && a.country !== "US" ? a.country : null,
  ].filter((l): l is string => Boolean(l && l.trim()));
}

function mapLine(li: Stripe.LineItem): OrderLine {
  const price = li.price;
  const product = price && typeof price.product === "object" ? price.product : null;
  const live = product && !("deleted" in product && product.deleted) ? product : null;
  const meta = (live as Stripe.Product | null)?.metadata ?? {};
  const size = (price?.metadata?.["variant"] || price?.nickname || "").trim() || null;
  return {
    name: (live as Stripe.Product | null)?.name ?? li.description ?? "Item",
    color: meta["color"]?.trim() || null,
    size,
    quantity: li.quantity ?? 1,
    unitAmount: price?.unit_amount ?? null,
    amountTotal: li.amount_subtotal ?? li.amount_total ?? 0,
  };
}

export function mapOrderDetail(
  session: Stripe.Checkout.Session,
  lineItems: Stripe.LineItem[],
): OrderDetail {
  const pi = paymentIntentOf(session);
  const meta = pi?.metadata ?? {};
  const shipment: OrderShipment | null =
    meta[FULFILLMENT_KEY] === SHIPPED
      ? {
          carrier: meta["carrier"] || "Other",
          trackingNumber: meta["tracking_number"] ?? "",
          trackingUrl: meta["tracking_number"]
            ? trackingUrl(meta["carrier"] ?? "", meta["tracking_number"])
            : null,
          shippedAt: meta["shipped_at"] || null,
          shippedBy: meta["shipped_by"] || null,
        }
      : null;
  return {
    ...mapOrderListItem(session),
    phone: session.customer_details?.phone ?? null,
    shipTo: addressOf(session),
    items: lineItems.map(mapLine),
    subtotal: session.amount_subtotal ?? 0,
    shipping: session.total_details?.amount_shipping ?? 0,
    tax: session.total_details?.amount_tax ?? 0,
    discount: session.total_details?.amount_discount ?? 0,
    refunded: refundedAmount(pi),
    paymentIntentId: idOf(session.payment_intent),
    shipment,
    livemode: session.livemode,
  };
}

const sessionId = z.string().regex(/^cs_(test|live)_[A-Za-z0-9]{1,200}$/, "Unknown order");

export const orderActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("markShipped"),
    sessionId,
    carrier: z.enum(CARRIERS),
    trackingNumber: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9 -]{4,40}$/, "Enter the tracking number (letters and digits)")
      .or(z.literal("")),
  }),
  z.object({ action: z.literal("markUnshipped"), sessionId }),
]);
export type OrderAction = z.infer<typeof orderActionSchema>;

export const isSessionId = (id: string) => sessionId.safeParse(id).success;

/** PaymentIntent metadata for an order action ("" deletes a key). */
export function shipmentMetadata(
  action: OrderAction,
  by: string,
  now: Date,
): Record<string, string> {
  if (action.action === "markUnshipped") {
    return {
      [FULFILLMENT_KEY]: "ready_to_ship",
      carrier: "",
      tracking_number: "",
      shipped_at: "",
      shipped_by: "",
    };
  }
  return {
    [FULFILLMENT_KEY]: SHIPPED,
    carrier: action.carrier,
    tracking_number: action.trackingNumber.replace(/\s+/g, ""),
    shipped_at: now.toISOString(),
    shipped_by: by,
  };
}
