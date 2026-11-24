/** Server-only Stripe webhook handler, mounted at POST /api/stripe/webhook. */
import Stripe from "stripe";
import { getStripe, readSecret } from "./stripe.server";
import {
  FULFILLMENT_KEY,
  shouldUpdateStatus,
  webhookAction,
  type WebhookAction,
} from "./stripe-webhook";

type PaymentIntents = Pick<Stripe["paymentIntents"], "retrieve" | "update">;

export type WebhookDeps = {
  webhookSecret: () => string | undefined;
  paymentIntents: () => PaymentIntents;
};

const defaultDeps: WebhookDeps = {
  webhookSecret: () => readSecret("STRIPE_WEBHOOK_SECRET"),
  paymentIntents: () => getStripe().paymentIntents,
};

const cryptoProvider = Stripe.createSubtleCryptoProvider();

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

/** Records the fulfillment status on the order's PaymentIntent (idempotent). */
async function recordFulfillment(
  { status, session }: WebhookAction,
  paymentIntents: PaymentIntents,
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

  // Fully discounted orders have no PaymentIntent; the log line and the Dashboard session are the record.
  if (!piId) return;

  const pi = await paymentIntents.retrieve(piId);
  if (!shouldUpdateStatus(pi.metadata?.[FULFILLMENT_KEY], status)) return;
  await paymentIntents.update(piId, {
    metadata: { [FULFILLMENT_KEY]: status, checkout_session: session.id },
  });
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
    await recordFulfillment(action, deps.paymentIntents());
  } catch (error) {
    // Non-2xx makes Stripe retry with backoff (up to 3 days in live mode).
    console.error(`stripe webhook ${event.id} (${event.type}) failed`, error);
    return json({ error: "Processing failed" }, 500);
  }
  return json({ received: true });
}
