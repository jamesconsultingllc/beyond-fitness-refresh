/** Server-only Stripe webhook handler, mounted at POST /api/stripe/webhook. */
import Stripe from "stripe";
import { indexCatalog } from "@bpf/shared/checkout-core";
import type { Product } from "@bpf/shared/catalog-core";
import {
  STOCK_DEDUCTED_KEY,
  planStockChanges,
  priceUpdateParams,
  stockAlertEmail,
  type OrderLine,
  type StockPrice,
} from "./inventory";
import { inventoryConfig } from "@bpf/shared/site";
import { getStripe, readBinding, readSecret } from "@bpf/shared/stripe.server";
import {
  FULFILLMENT_KEY,
  shouldUpdateStatus,
  webhookAction,
  type WebhookAction,
} from "@bpf/shared/stripe-webhook";

type PaymentIntents = Pick<Stripe["paymentIntents"], "retrieve" | "update">;

/** What stock deduction needs; null when stock isn't tracked by this app. */
export type InventoryDeps = {
  /** Shop catalog, for readable item names in alerts. */
  loadCatalog: () => Promise<Product[]>;
  listLineItems: (sessionId: string) => Promise<OrderLine[]>;
  retrievePrice: (priceId: string) => Promise<StockPrice>;
  updatePrice: (priceId: string, params: Stripe.PriceUpdateParams) => Promise<unknown>;
  /** Sends a stock alert; null when email isn't configured (alerts are then only logged). */
  sendAlert: ((message: { subject: string; text: string }) => Promise<void>) | null;
};

export type WebhookDeps = {
  webhookSecret: () => string | undefined;
  paymentIntents: () => PaymentIntents;
  inventory: () => InventoryDeps | null;
};

/** Cloudflare `send_email` binding (structured send API). */
type EmailBinding = {
  send: (message: {
    from: string;
    to: string | string[];
    subject: string;
    text: string;
  }) => Promise<unknown>;
};

function defaultSendAlert(): InventoryDeps["sendAlert"] {
  const binding = readBinding<EmailBinding>("STOCK_ALERT_EMAIL");
  const to = readSecret("STOCK_ALERT_TO")
    ?.split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!binding || !to?.length) return null;
  return async ({ subject, text }) => {
    await binding.send({ from: inventoryConfig.alertFrom, to, subject, text });
  };
}

const defaultDeps: WebhookDeps = {
  webhookSecret: () => readSecret("STRIPE_WEBHOOK_SECRET"),
  paymentIntents: () => getStripe().paymentIntents,
  inventory: () => {
    const stripe = getStripe();
    return {
      loadCatalog: async () => {
        const { getStripeCatalog } = await import("@bpf/shared/catalog.server");
        return getStripeCatalog();
      },
      listLineItems: async (sessionId) => {
        const items = await stripe.checkout.sessions.listLineItems(sessionId, { limit: 100 });
        return items.data
          .filter((li) => li.price)
          .map((li) => ({ priceId: li.price!.id, quantity: li.quantity ?? 1 }));
      },
      retrievePrice: async (priceId) => {
        const price = await stripe.prices.retrieve(priceId, { expand: ["product"] });
        const product = price.product as Stripe.Product | Stripe.DeletedProduct;
        const defaultPrice = "deleted" in product ? null : product.default_price;
        const defaultId = typeof defaultPrice === "string" ? defaultPrice : defaultPrice?.id;
        return { ...price, isDefault: defaultId === price.id };
      },
      updatePrice: (priceId, params) => stripe.prices.update(priceId, params),
      sendAlert: defaultSendAlert(),
    };
  },
};

const cryptoProvider = Stripe.createSubtleCryptoProvider();

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

/** Deducts the order's quantities from each stock-tracked Price; returns the alert to send. */
async function deductStock(sessionId: string, inventory: InventoryDeps) {
  const lines = await inventory.listLineItems(sessionId);
  const ids = [...new Set(lines.map((l) => l.priceId))];
  const prices = new Map(
    await Promise.all(ids.map(async (id) => [id, await inventory.retrievePrice(id)] as const)),
  );
  const catalog = await inventory.loadCatalog().catch(() => []);
  const changes = planStockChanges(lines, prices, { index: indexCatalog(catalog) });
  for (const change of changes) {
    await inventory.updatePrice(change.priceId, priceUpdateParams(change));
  }
  console.log(
    JSON.stringify({
      msg: "stock deducted",
      session: sessionId,
      changes: changes.map(({ priceId, before, after, archive }) => ({
        priceId,
        before,
        after,
        archive,
      })),
    }),
  );
  return stockAlertEmail(changes);
}

/**
 * Records the order's fulfillment status on its PaymentIntent and, once it is paid, deducts
 * its stock. Idempotent: the PaymentIntent's `stock_deducted` flag stops retries and
 * repeated events from deducting twice.
 */
async function recordFulfillment(
  { status, session }: WebhookAction,
  paymentIntents: PaymentIntents,
  inventory: InventoryDeps | null,
) {
  const piId =
    typeof session.payment_intent === "string"
      ? session.payment_intent
      : (session.payment_intent?.id ?? null);

  // No personal data in logs: IDs and amounts only.
  console.log(
    JSON.stringify({
      msg: "stripe order",
      status,
      session: session.id,
      payment_intent: piId,
      amount_total: session.amount_total,
      currency: session.currency,
    }),
  );

  // Fully discounted orders have no PaymentIntent to record on (and nothing to make a stock
  // deduction idempotent); the log line and the Dashboard session are the record.
  if (!piId) return;

  const pi = await paymentIntents.retrieve(piId);
  const current = pi.metadata ?? {};
  const updateStatus = shouldUpdateStatus(current[FULFILLMENT_KEY], status);
  const deduct =
    inventory !== null && status === "ready_to_ship" && current[STOCK_DEDUCTED_KEY] !== "true";
  if (!updateStatus && !deduct) return;

  const alert = deduct ? await deductStock(session.id, inventory) : null;

  await paymentIntents.update(piId, {
    metadata: {
      ...(updateStatus ? { [FULFILLMENT_KEY]: status, checkout_session: session.id } : {}),
      ...(deduct ? { [STOCK_DEDUCTED_KEY]: "true" } : {}),
    },
  });

  if (alert && inventory) {
    if (!inventory.sendAlert) {
      console.warn(JSON.stringify({ msg: "stock alert (email not configured)", ...alert }));
      return;
    }
    try {
      await inventory.sendAlert(alert);
    } catch (error) {
      // Stock is already deducted and flagged; a failed alert must not trigger a retry.
      console.error("stock alert email failed", error);
    }
  }
}

export async function handleStripeWebhook(
  request: Request,
  deps: WebhookDeps = defaultDeps,
): Promise<Response> {
  const secret = deps.webhookSecret();
  if (!secret) {
    console.error("STRIPE_WEBHOOK_SECRET is not configured");
    return json({ error: "Webhook not configured" }, 500);
  }

  const signature = request.headers.get("stripe-signature");
  if (!signature) return json({ error: "Missing signature" }, 400);

  // Verify against the raw body: re-serialized JSON would break the signature.
  const payload = await request.text();
  let event: Stripe.Event;
  try {
    event = await Stripe.webhooks.constructEventAsync(
      payload,
      signature,
      secret,
      undefined,
      cryptoProvider,
    );
  } catch {
    return json({ error: "Invalid signature" }, 400);
  }

  const action = webhookAction(event);
  if (!action) return json({ received: true, ignored: event.type });

  try {
    await recordFulfillment(action, deps.paymentIntents(), deps.inventory());
  } catch (error) {
    // Non-2xx makes Stripe retry with backoff (up to 3 days in live mode).
    console.error(`stripe webhook ${event.id} (${event.type}) failed`, error);
    return json({ error: "Processing failed" }, 500);
  }
  return json({ received: true });
}
