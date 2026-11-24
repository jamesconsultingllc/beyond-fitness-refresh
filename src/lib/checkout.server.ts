/** Server-only implementations behind the checkout server functions in ./checkout. */
import { getRequest } from "@tanstack/react-start/server";
import type Stripe from "stripe";
import { getCatalog } from "./catalog.server";
import {
  assertAvailable,
  buildSessionParams,
  CheckoutError,
  indexCatalog,
  isSessionId,
  mapSessionToSummary,
  parseCheckoutLines,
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
    // Allowlist: only Prices of products listed in the shop (from Stripe, never the client).
    const catalog = await getCatalog();
    const lines = parseCheckoutLines(input, catalog);
    const stripe = getStripe();

    // Fresh reads every time: Stripe is the source of truth for active state and Stockly stock.
    const prices = await Promise.all(lines.map((l) => retrievePrice(stripe, l.priceId)));
    assertAvailable(lines, prices, indexCatalog(catalog));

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
    const [session, lineItems, catalog] = await Promise.all([
      stripe.checkout.sessions.retrieve(sessionId),
      // Expanding line_items on the session returns only the first 10; list them instead.
      stripe.checkout.sessions.listLineItems(sessionId, { limit: 100 }),
      // Only for size labels; the summary still works (Stripe descriptions) without it.
      getCatalog().catch(() => []),
    ]);
    return mapSessionToSummary(session, lineItems.data, catalog);
  } catch (error) {
    if (!isMissingResource(error)) console.error("getOrderSummary failed", error);
    return null;
  }
}
