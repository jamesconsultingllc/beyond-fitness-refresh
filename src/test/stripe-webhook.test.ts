import { beforeEach, describe, expect, it, vi } from "vitest";
import Stripe from "stripe";
import { shouldUpdateStatus, webhookAction } from "@/lib/stripe-webhook";
import { handleStripeWebhook, type WebhookDeps } from "@/lib/stripe-webhook.server";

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
};

beforeEach(() => {
  metadata = {};
  retrieve.mockClear();
  update.mockClear();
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
