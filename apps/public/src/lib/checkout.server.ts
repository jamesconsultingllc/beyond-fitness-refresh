/** Server-only implementations behind the checkout server functions in ./checkout. */
import { getCatalog, getStripeCatalog } from "@bpf/shared/catalog.server";
import {
  CheckoutError,
  isSessionId,
  mapSessionToSummary,
  type OrderSummary,
} from "@bpf/shared/checkout-core";
import { getStripe, isMissingResource } from "@bpf/shared/stripe.server";
import { createShopifyCheckout } from "@bpf/shared/shopify.server";

const GENERIC_ERROR = "Checkout is unavailable right now. Please try again in a moment.";

export async function createCheckoutSession(input: unknown): Promise<{ url: string }> {
  try {
    const catalog = await getCatalog();
    return await createShopifyCheckout(input, catalog);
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
      getStripeCatalog().catch(() => []),
    ]);
    return mapSessionToSummary(session, lineItems.data, catalog);
  } catch (error) {
    if (!isMissingResource(error)) console.error("getOrderSummary failed", error);
    return null;
  }
}
