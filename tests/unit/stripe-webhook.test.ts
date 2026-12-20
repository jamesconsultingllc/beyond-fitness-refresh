import { beforeEach, describe, expect, it, vi } from "vitest";
import Stripe from "stripe";
import { shouldUpdateStatus, webhookAction } from "@bpf/shared/stripe-webhook";
import {
  handleStripeWebhook,
  type InventoryDeps,
  type WebhookDeps,
} from "../../apps/public/src/lib/stripe-webhook.server";
import type { StockPrice } from "../../apps/public/src/lib/inventory";

const SECRET = "whsec_unit_test_only";

const session = (over: Record<string, unknown> = {}) => ({
  id: "cs_test_123",
  object: "checkout.session",
  mode: "payment",
  status: "complete",
  payment_status: "paid",
  payment_intent: "pi_123",
  amount_total: 7836,
  currency: "usd",
  ...over,
});

const event = (type: string, object: Record<string, unknown> = session()) => ({
  id: "evt_123",
  object: "event",
  type,
  data: { object },
});

async function signedRequest(body: unknown, secret = SECRET) {
  const payload = JSON.stringify(body);
  const header = await Stripe.webhooks.generateTestHeaderStringAsync({
    payload,
    secret,
    cryptoProvider: Stripe.createSubtleCryptoProvider(),
  });
  return new Request("https://example.dev/api/stripe/webhook", {
    method: "POST",
    headers: { "stripe-signature": header, "content-type": "application/json" },
    body: payload,
  });
}

let metadata: Record<string, string>;
const retrieve = vi.fn(async () => ({ metadata }));
const update = vi.fn(async (_id: string, params: { metadata: Record<string, string> }) => {
  metadata = { ...metadata, ...params.metadata };
  return { metadata };
});
const deps: WebhookDeps = {
  webhookSecret: () => SECRET,
  paymentIntents: () =>
    ({ retrieve, update }) as unknown as ReturnType<WebhookDeps["paymentIntents"]>,
  inventory: () => null,
};

// In-memory stand-in for Stripe Prices + line items + the email binding.
let prices: Map<string, StockPrice>;
let lineItems: { priceId: string; quantity: number }[];
const updatePrice = vi.fn(async (id: string, params: Stripe.PriceUpdateParams) => {
  const p = prices.get(id)!;
  prices.set(id, {
    ...p,
    active: params.active ?? p.active,
    metadata: { ...p.metadata, ...(params.metadata as Record<string, string>) },
  });
});
const sendAlert = vi.fn(async (_m: { subject: string; text: string }) => {});
const inventory: InventoryDeps = {
  loadCatalog: async () => [],
  listLineItems: async () => lineItems,
  retrievePrice: async (id) => prices.get(id)!,
  updatePrice,
  sendAlert,
};
const withStock: WebhookDeps = { ...deps, inventory: () => inventory };
const stock = (id: string) => prices.get(id)!.metadata["st_remaining_stock_quantity"];

beforeEach(() => {
  metadata = {};
  prices = new Map([
    ["price_a", { id: "price_a", active: true, metadata: { st_remaining_stock_quantity: "7" } }],
    ["price_b", { id: "price_b", active: true, metadata: { st_remaining_stock_quantity: "1" } }],
    ["price_free", { id: "price_free", active: true, metadata: {} }],
  ]);
  lineItems = [{ priceId: "price_a", quantity: 5 }];
  retrieve.mockClear();
  update.mockClear();
  updatePrice.mockClear();
  sendAlert.mockClear();
  sendAlert.mockImplementation(async () => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("webhookAction", () => {
  const action = (type: string, over?: Record<string, unknown>) =>
    webhookAction(event(type, session(over)) as unknown as Stripe.Event)?.status ?? null;

  it("marks paid sessions ready to ship", () => {
    expect(action("checkout.session.completed")).toBe("ready_to_ship");
    expect(action("checkout.session.completed", { payment_status: "no_payment_required" })).toBe(
      "ready_to_ship",
    );
    expect(action("checkout.session.async_payment_succeeded")).toBe("ready_to_ship");
  });

  it("waits on delayed payments and records failures", () => {
    expect(action("checkout.session.completed", { payment_status: "unpaid" })).toBe(
      "awaiting_payment",
    );
    expect(action("checkout.session.async_payment_failed")).toBe("payment_failed");
  });

  it("ignores other events and non-payment sessions", () => {
    expect(action("checkout.session.expired")).toBeNull();
    expect(action("customer.created")).toBeNull();
    expect(action("checkout.session.completed", { mode: "setup" })).toBeNull();
  });
});

describe("shouldUpdateStatus", () => {
  it("never downgrades a final status and skips repeats", () => {
    expect(shouldUpdateStatus(undefined, "awaiting_payment")).toBe(true);
    expect(shouldUpdateStatus("ready_to_ship", "awaiting_payment")).toBe(false);
    expect(shouldUpdateStatus("payment_failed", "awaiting_payment")).toBe(false);
    expect(shouldUpdateStatus("ready_to_ship", "ready_to_ship")).toBe(false);
    expect(shouldUpdateStatus("awaiting_payment", "ready_to_ship")).toBe(true);
    expect(shouldUpdateStatus("awaiting_payment", "payment_failed")).toBe(true);
  });
});

describe("handleStripeWebhook", () => {
  it("rejects requests without a valid signature", async () => {
    const unsigned = new Request("https://example.dev/api/stripe/webhook", {
      method: "POST",
      body: "{}",
    });
    expect((await handleStripeWebhook(unsigned, deps)).status).toBe(400);

    const wrongSecret = await signedRequest(event("checkout.session.completed"), "whsec_other");
    expect((await handleStripeWebhook(wrongSecret, deps)).status).toBe(400);

    const req = await signedRequest(event("checkout.session.completed"));
    const tampered = new Request(req.url, {
      method: "POST",
      headers: req.headers,
      body: JSON.stringify(event("checkout.session.completed", session({ amount_total: 1 }))),
    });
    expect((await handleStripeWebhook(tampered, deps)).status).toBe(400);
    expect(update).not.toHaveBeenCalled();
  });

  it("returns 500 when the webhook secret is not configured", async () => {
    const req = await signedRequest(event("checkout.session.completed"));
    const res = await handleStripeWebhook(req, { ...deps, webhookSecret: () => undefined });
    expect(res.status).toBe(500);
  });

  it("tags a paid order's PaymentIntent ready_to_ship, once", async () => {
    const res = await handleStripeWebhook(
      await signedRequest(event("checkout.session.completed")),
      deps,
    );
    expect(res.status).toBe(200);
    expect(update).toHaveBeenCalledWith("pi_123", {
      metadata: { fulfillment_status: "ready_to_ship", checkout_session: "cs_test_123" },
    });

    // Stripe retries deliver the same event again: no second write.
    await handleStripeWebhook(await signedRequest(event("checkout.session.completed")), deps);
    expect(update).toHaveBeenCalledTimes(1);
  });

  it("handles delayed payments arriving out of order", async () => {
    await handleStripeWebhook(
      await signedRequest(event("checkout.session.async_payment_succeeded")),
      deps,
    );
    await handleStripeWebhook(
      await signedRequest(
        event("checkout.session.completed", session({ payment_status: "unpaid" })),
      ),
      deps,
    );
    expect(metadata["fulfillment_status"]).toBe("ready_to_ship");
  });

  it("acknowledges ignored events without touching Stripe", async () => {
    const res = await handleStripeWebhook(
      await signedRequest(event("checkout.session.expired")),
      deps,
    );
    expect(res.status).toBe(200);
    expect(retrieve).not.toHaveBeenCalled();
  });

  it("skips the write for orders without a PaymentIntent", async () => {
    const res = await handleStripeWebhook(
      await signedRequest(event("checkout.session.completed", session({ payment_intent: null }))),
      deps,
    );
    expect(res.status).toBe(200);
    expect(retrieve).not.toHaveBeenCalled();
  });

  it("returns 500 so Stripe retries when recording fails", async () => {
    retrieve.mockRejectedValueOnce(new Error("Stripe down"));
    const res = await handleStripeWebhook(
      await signedRequest(event("checkout.session.completed")),
      deps,
    );
    expect(res.status).toBe(500);
  });
});

describe("stock deduction", () => {
  const completed = async () =>
    handleStripeWebhook(await signedRequest(event("checkout.session.completed")), withStock);

  it("deducts a paid order once, flags the PaymentIntent and alerts on low stock", async () => {
    expect((await completed()).status).toBe(200);
    expect(stock("price_a")).toBe("2");
    expect(update).toHaveBeenCalledWith("pi_123", {
      metadata: {
        fulfillment_status: "ready_to_ship",
        checkout_session: "cs_test_123",
        stock_deducted: "true",
      },
    });
    expect(sendAlert).toHaveBeenCalledTimes(1);
    expect(sendAlert.mock.calls[0]![0].subject).toMatch(/^Low stock:/);

    // Retried / repeated event: no second deduction, no second email.
    await completed();
    expect(stock("price_a")).toBe("2");
    expect(updatePrice).toHaveBeenCalledTimes(1);
    expect(sendAlert).toHaveBeenCalledTimes(1);
  });

  it("archives a price that sells out", async () => {
    lineItems = [
      { priceId: "price_b", quantity: 1 },
      { priceId: "price_free", quantity: 3 },
    ];
    await completed();
    expect(prices.get("price_b")).toMatchObject({ active: false });
    expect(stock("price_b")).toBe("0");
    expect(prices.get("price_free")!.metadata).toEqual({});
    expect(sendAlert.mock.calls[0]![0].subject).toMatch(/^Sold out:/);
  });

  it("waits for payment: no deduction while unpaid, deducts on async success", async () => {
    await handleStripeWebhook(
      await signedRequest(
        event("checkout.session.completed", session({ payment_status: "unpaid" })),
      ),
      withStock,
    );
    expect(updatePrice).not.toHaveBeenCalled();
    await handleStripeWebhook(
      await signedRequest(event("checkout.session.async_payment_succeeded")),
      withStock,
    );
    expect(stock("price_a")).toBe("2");
  });

  it("never deducts for failed payments", async () => {
    await handleStripeWebhook(
      await signedRequest(event("checkout.session.async_payment_failed")),
      withStock,
    );
    expect(updatePrice).not.toHaveBeenCalled();
  });

  it("deducts on a retry if a previous attempt tagged the order but didn't deduct", async () => {
    metadata = { fulfillment_status: "ready_to_ship" };
    await completed();
    expect(stock("price_a")).toBe("2");
    expect(update).toHaveBeenCalledWith("pi_123", { metadata: { stock_deducted: "true" } });
  });

  it("returns 500 (Stripe retries) when a stock update fails, without flagging the order", async () => {
    updatePrice.mockRejectedValueOnce(new Error("Stripe down"));
    expect((await completed()).status).toBe(500);
    expect(update).not.toHaveBeenCalled();
  });

  it("still succeeds when the alert email fails or isn't configured", async () => {
    sendAlert.mockRejectedValueOnce(new Error("Email Routing not set up"));
    expect((await completed()).status).toBe(200);
    expect(metadata["stock_deducted"]).toBe("true");

    metadata = {};
    prices.set("price_a", {
      id: "price_a",
      active: true,
      metadata: { st_remaining_stock_quantity: "7" },
    });
    const noEmail: WebhookDeps = { ...deps, inventory: () => ({ ...inventory, sendAlert: null }) };
    const res = await handleStripeWebhook(
      await signedRequest(event("checkout.session.completed")),
      noEmail,
    );
    expect(res.status).toBe(200);
    expect(stock("price_a")).toBe("2");
  });

  it("leaves stock alone when stock tracking is off (no inventory deps)", async () => {
    await handleStripeWebhook(await signedRequest(event("checkout.session.completed")), deps);
    expect(updatePrice).not.toHaveBeenCalled();
    expect(metadata["stock_deducted"]).toBeUndefined();
  });
});
