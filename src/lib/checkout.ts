import { createServerFn } from "@tanstack/react-start";
import type { CheckoutLine, OrderSummary } from "./checkout-core";

export type { CheckoutLine, OrderSummary } from "./checkout-core";

// Server functions: handlers run only in the Worker. The server modules are imported lazily
// inside the handlers so the Stripe SDK and secrets never reach the client bundle.
const startCheckoutFn = createServerFn({ method: "POST" })
  .validator((data: unknown) => data)
  .handler(async ({ data }) => {
    const { createCheckoutSession } = await import("./checkout.server");
    return createCheckoutSession(data);
  });

const getOrderSummaryFn = createServerFn({ method: "GET" })
  .validator((data: unknown) => data)
  .handler(async ({ data }) => {
    const { retrieveOrderSummary } = await import("./checkout.server");
    return retrieveOrderSummary(data);
  });

/**
 * Creates an authoritative Shopify cart and returns its hosted checkout URL.
 * Throws an Error whose message is safe to show the customer (e.g. an item sold out).
 */
export async function startCheckout(lines: CheckoutLine[]): Promise<{ url: string }> {
  return startCheckoutFn({ data: lines });
}

/**
 * Looks up a Checkout session for the success page. Returns null when it can't be found.
 * In `vite dev`, cs_test_sample / cs_test_processing / cs_test_unpaid return sample data so
 * each page state can be previewed without Stripe.
 */
export async function getOrderSummary(sessionId: string): Promise<OrderSummary | null> {
  if (import.meta.env.DEV) {
    if (sessionId.startsWith("cs_test_sample")) return sample("paid");
    if (sessionId.startsWith("cs_test_processing")) return sample("processing");
    if (sessionId.startsWith("cs_test_unpaid")) return sample("not_paid");
  }
  return getOrderSummaryFn({ data: sessionId });
}

const sample = (status: OrderSummary["status"]): OrderSummary => ({
  status,
  orderRef: "A1B2C3D4",
  createdAt: "2026-11-24T15:30:00.000Z",
  email: "jordan@example.com",
  customerName: "Jordan Smith",
  shipTo: { name: "Jordan Smith", city: "Duncanville", state: "TX" },
  items: [
    { name: "BPF Training Tee", variant: "M", quantity: 2, amountTotal: 5000 },
    { name: "BPF Shaker Bottle", variant: null, quantity: 1, amountTotal: 1500 },
  ],
  subtotal: 6500,
  shipping: 800,
  tax: 536,
  discount: 0,
  total: 7836,
  currency: "usd",
});

export function formatMoney(cents: number, currency = "usd") {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(cents / 100);
}
