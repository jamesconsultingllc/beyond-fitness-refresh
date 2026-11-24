/** Server-only implementations behind the checkout server functions in ./checkout. */
import { getRequest } from "@tanstack/react-start/server";
import type Stripe from "stripe";
import {
  buildSessionParams,
  CheckoutError,
  isPurchasable,
  isSessionId,
  itemLabel,
  mapSessionToSummary,
  parseCheckoutLines,
  soldOutMessage,
  type OrderSummary,
} from "./checkout-core";
import { checkoutConfig } from "./site";
import { getStripe, isMissingResource } from "./stripe.server";

const GENERIC_ERROR = "Checkout is unavailable right now. Please try again in a moment.";

async function retrievePrice(stripe: Stripe, priceId: string) {
  try {
    return await stripe.prices.retrieve(priceId, { expand: ["product"] });
  } catch (error) {
    if (isMissingResource(error)) return null;
    throw error;
  }
}

export async function createCheckoutSession(input: unknown): Promise<{ url: string }> {
  try {
    const lines = parseCheckoutLines(input);
    const stripe = getStripe();

    const prices = await Promise.all(lines.map((l) => retrievePrice(stripe, l.priceId)));
    const unavailable = lines.filter((_, i) => !isPurchasable(prices[i] ?? null));
    if (unavailable.length) {
      throw new CheckoutError(soldOutMessage(unavailable.map((l) => itemLabel(l.priceId))));
    }

    const origin = new URL(getRequest().url).origin;
    const session = await stripe.checkout.sessions.create(
      buildSessionParams(lines, origin, checkoutConfig, Date.now()),
    );
    if (!session.url) throw new Error(`Checkout Session ${session.id} has no URL`);
    return { url: session.url };
  } catch (error) {
    if (error instanceof CheckoutError) throw error;
    console.error("startCheckout failed", error);
    throw new Error(GENERIC_ERROR);
  }
}

export async function retrieveOrderSummary(sessionId: unknown): Promise<OrderSummary | null> {
  if (!isSessionId(sessionId)) return null;
  try {
    const stripe = getStripe();
    const [session, lineItems] = await Promise.all([
      stripe.checkout.sessions.retrieve(sessionId),
      // Expanding line_items on the session returns only the first 10; list them instead.
      stripe.checkout.sessions.listLineItems(sessionId, { limit: 100 }),
    ]);
    return mapSessionToSummary(session, lineItems.data);
  } catch (error) {
    if (!isMissingResource(error)) console.error("getOrderSummary failed", error);
    return null;
  }
}
