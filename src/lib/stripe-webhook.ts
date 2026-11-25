/**
 * Pure webhook logic (no secrets, no Stripe client): which events matter and what fulfillment
 * status each one implies. See ./stripe-webhook.server.ts for the HTTP handler.
 */
import type Stripe from "stripe";

/** Events the Stripe webhook endpoint must be subscribed to. */
export const WEBHOOK_EVENTS = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
] as const;

/**
 * Stored in PaymentIntent metadata `fulfillment_status`, so orders can be filtered in the
 * Stripe Dashboard: ready_to_ship = paid and needs packing.
 */
export type FulfillmentStatus = "awaiting_payment" | "ready_to_ship" | "payment_failed";

export const FULFILLMENT_KEY = "fulfillment_status";

export type WebhookAction = {
  status: FulfillmentStatus;
  session: Stripe.Checkout.Session;
};

/**
 * Maps an event to a fulfillment status, or null when there is nothing to do.
 * `checkout.session.completed` can arrive while still unpaid (delayed payment methods such as
 * bank debits); those orders wait for async_payment_succeeded / _failed.
 */
export function webhookAction(event: Stripe.Event): WebhookAction | null {
  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object;
      if (session.mode !== "payment") return null;
      const paid = session.payment_status !== "unpaid";
      return { status: paid ? "ready_to_ship" : "awaiting_payment", session };
    }
    case "checkout.session.async_payment_succeeded":
      return { status: "ready_to_ship", session: event.data.object };
    case "checkout.session.async_payment_failed":
      return { status: "payment_failed", session: event.data.object };
    default:
      return null;
  }
}

/**
 * Whether to write `next` over the current status. Events can arrive out of order or be
 * retried, so a final status (ready_to_ship / payment_failed) is never replaced by
 * awaiting_payment, and writing the same status again is skipped.
 */
export function shouldUpdateStatus(current: string | undefined, next: FulfillmentStatus) {
  if (current === next) return false;
  // Marked shipped in the admin: a retried or late event must not reopen the order.
  if (current === "shipped") return false;
  if (next === "awaiting_payment") return current === undefined || current === "";
  return true;
}
