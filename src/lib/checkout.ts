export type CheckoutLine = { priceId: string; quantity: number };

export type OrderSummary = {
  status: "paid" | "processing" | "not_paid";
  /** Short human-friendly reference shown to the customer. */
  orderRef: string;
  /** ISO timestamp. */
  createdAt: string;
  email: string | null;
  customerName: string | null;
  /** City/state only: the page URL carries the session ID, so no street address. */
  shipTo: { name: string | null; city: string | null; state: string | null } | null;
  /** Amounts in cents. */
  items: { name: string; variant: string | null; quantity: number; amountTotal: number }[];
  subtotal: number;
  shipping: number;
  tax: number;
  discount: number;
  total: number;
  currency: string;
};

/**
 * Starts a Stripe Checkout session and returns its URL.
 * Stub — replaced by Worker server function.
 */
export async function startCheckout(_lines: CheckoutLine[]): Promise<{ url: string }> {
  throw new Error("Checkout is not configured yet");
}

const sampleItems: OrderSummary["items"] = [
  { name: "BPF Training Tee", variant: "M", quantity: 2, amountTotal: 5000 },
  { name: "BPF Shaker Bottle", variant: null, quantity: 1, amountTotal: 1500 },
];

const sample = (status: OrderSummary["status"]): OrderSummary => ({
  status,
  orderRef: "A1B2C3D4",
  createdAt: "2026-11-24T15:30:00.000Z",
  email: "jordan@example.com",
  customerName: "Jordan Smith",
  shipTo: { name: "Jordan Smith", city: "Duncanville", state: "TX" },
  items: sampleItems,
  subtotal: 6500,
  shipping: 800,
  tax: 536,
  discount: 0,
  total: 7836,
  currency: "usd",
});

/**
 * Looks up a completed Checkout session for the success page.
 * Stub — replaced by Worker server function. Returns sample data for
 * cs_test_sample / cs_test_processing / cs_test_unpaid so each page state can be previewed.
 */
export async function getOrderSummary(sessionId: string): Promise<OrderSummary | null> {
  if (sessionId.startsWith("cs_test_sample")) return sample("paid");
  if (sessionId.startsWith("cs_test_processing")) return sample("processing");
  if (sessionId.startsWith("cs_test_unpaid")) return sample("not_paid");
  return null;
}

export function formatMoney(cents: number, currency = "usd") {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(cents / 100);
}
