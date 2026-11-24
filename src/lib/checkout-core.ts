/**
 * Pure checkout logic shared by the server functions and their tests: input validation,
 * Checkout Session parameters and the Session → OrderSummary mapping. No Stripe client or
 * secrets here, so it is safe to import anywhere (Stripe is imported for types only).
 */
import { z } from "zod";
import type Stripe from "stripe";
import { MAX_QTY_PER_LINE, products, type Product } from "./site";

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

export type CheckoutConfig = {
  shippingRateIds: readonly string[];
  allowedCountries: readonly string[];
  sessionTtlMinutes: number;
};

/** Most distinct lines one checkout may contain. */
export const MAX_LINES = 20;

/** An error whose message is safe to show the customer as-is. */
export class CheckoutError extends Error {
  override name = "CheckoutError";
}

type CatalogEntry = { name: string; variant: string | null; soldOut: boolean };

/** Price ID → product name / variant label, built from the site catalog. */
export function indexCatalog(catalog: readonly Product[] = products) {
  const index = new Map<string, CatalogEntry>();
  for (const p of catalog) {
    if (p.priceId) index.set(p.priceId, { name: p.name, variant: null, soldOut: !!p.soldOut });
    for (const v of p.variants ?? []) {
      index.set(v.priceId, { name: p.name, variant: v.label, soldOut: !!(p.soldOut || v.soldOut) });
    }
  }
  return index;
}

/** "BPF Training Tee (M)" / "BPF Shaker Bottle" — falls back to a neutral label. */
export function itemLabel(priceId: string, index = indexCatalog()) {
  const e = index.get(priceId);
  if (!e) return "An item in your cart";
  return e.variant ? `${e.name} (${e.variant})` : e.name;
}

function joinLabels(labels: string[]) {
  if (labels.length <= 1) return labels.join("");
  return `${labels.slice(0, -1).join(", ")} and ${labels.at(-1)}`;
}

export function soldOutMessage(labels: string[]) {
  const verb = labels.length === 1 ? "is" : "are";
  return `Sorry, ${joinLabels(labels)} ${verb} sold out. Please remove it from your cart and try again.`;
}

const lineSchema = z.object({
  priceId: z.string().min(1).max(255),
  quantity: z.number().int().min(1).max(MAX_QTY_PER_LINE),
});

const linesSchema = z.array(lineSchema).min(1).max(MAX_LINES);

/**
 * Validates untrusted cart lines from the browser. Only Price IDs in the site catalog are
 * accepted (allowlist); duplicate IDs are merged and must stay within MAX_QTY_PER_LINE.
 * Throws CheckoutError with a customer-safe message.
 */
export function parseCheckoutLines(
  input: unknown,
  catalog: readonly Product[] = products,
): CheckoutLine[] {
  const parsed = linesSchema.safeParse(input);
  if (!parsed.success) {
    throw new CheckoutError(
      "Your cart couldn't be checked out. Please refresh the page and try again.",
    );
  }

  const index = indexCatalog(catalog);
  const merged = new Map<string, number>();
  for (const { priceId, quantity } of parsed.data) {
    if (!index.has(priceId)) {
      throw new CheckoutError(
        "Your cart has an item that's no longer available. Please remove it and try again.",
      );
    }
    merged.set(priceId, (merged.get(priceId) ?? 0) + quantity);
  }

  const lines = [...merged].map(([priceId, quantity]) => ({ priceId, quantity }));
  const tooMany = lines.find((l) => l.quantity > MAX_QTY_PER_LINE);
  if (tooMany) {
    throw new CheckoutError(
      `You can order up to ${MAX_QTY_PER_LINE} of ${itemLabel(tooMany.priceId, index)}.`,
    );
  }

  const soldOut = lines.filter((l) => index.get(l.priceId)!.soldOut);
  if (soldOut.length)
    throw new CheckoutError(soldOutMessage(soldOut.map((l) => itemLabel(l.priceId, index))));

  return lines;
}

/** A Price can be bought only while it and its Product are active (Stockly archives at zero stock). */
export function isPurchasable(price: Stripe.Price | null) {
  if (!price || !price.active) return false;
  const product = price.product;
  if (typeof product === "string") return true;
  if ("deleted" in product && product.deleted) return false;
  return (product as Stripe.Product).active;
}

/** Price metadata key where the Stockly app keeps the units left to sell. */
export const STOCK_REMAINING_KEY = "st_remaining_stock_quantity";

/**
 * Units left according to Stockly, or null when the Price isn't stock-tracked (missing or
 * unreadable metadata), in which case it isn't limited here.
 */
export function remainingStock(price: Pick<Stripe.Price, "metadata"> | null): number | null {
  const raw = price?.metadata?.[STOCK_REMAINING_KEY];
  if (raw === undefined || !/^\s*-?\d+\s*$/.test(raw)) return null;
  return Math.max(0, Number.parseInt(raw, 10));
}

/**
 * Checks the retrieved Prices (same order as `lines`) against what the customer wants.
 * Throws CheckoutError naming every item that is sold out (inactive Price/Product or zero
 * stock), otherwise every item asked for in a larger quantity than Stockly has left.
 * Best effort: two shoppers can still both pass before Stockly decrements after payment.
 */
export function assertAvailable(
  lines: CheckoutLine[],
  prices: (Stripe.Price | null)[],
  index = indexCatalog(),
) {
  const soldOut: string[] = [];
  const short: string[] = [];
  lines.forEach((line, i) => {
    const price = prices[i] ?? null;
    const left = remainingStock(price);
    const label = itemLabel(line.priceId, index);
    if (!isPurchasable(price) || left === 0) soldOut.push(label);
    else if (left !== null && line.quantity > left) short.push(`${left} of ${label}`);
  });

  if (soldOut.length) throw new CheckoutError(soldOutMessage(soldOut));
  if (short.length) {
    throw new CheckoutError(
      `Sorry, only ${joinLabels(short)} left. Please lower the quantity and try again.`,
    );
  }
}

export function buildSessionParams(
  lines: CheckoutLine[],
  origin: string,
  config: CheckoutConfig,
  nowMs: number,
): Stripe.Checkout.SessionCreateParams {
  return {
    mode: "payment",
    line_items: lines.map((l) => ({ price: l.priceId, quantity: l.quantity })),
    shipping_address_collection: {
      allowed_countries:
        config.allowedCountries as Stripe.Checkout.SessionCreateParams.ShippingAddressCollection.AllowedCountry[],
    },
    ...(config.shippingRateIds.length
      ? { shipping_options: config.shippingRateIds.map((id) => ({ shipping_rate: id })) }
      : {}),
    automatic_tax: { enabled: true },
    // One minute of slack so clock skew can't push us under Stripe's 30-minute minimum.
    expires_at: Math.floor(nowMs / 1000) + config.sessionTtlMinutes * 60 + 60,
    success_url: `${origin}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/checkout/cancel`,
  };
}

const SESSION_ID = /^cs_(test|live)_[A-Za-z0-9]{1,250}$/;

export function isSessionId(value: unknown): value is string {
  return typeof value === "string" && SESSION_ID.test(value);
}

function summaryStatus(session: Stripe.Checkout.Session): OrderSummary["status"] {
  if (session.payment_status === "paid" || session.payment_status === "no_payment_required") {
    return "paid";
  }
  if (session.status === "complete") return "processing";
  return "not_paid";
}

function idOf(ref: string | { id: string } | null | undefined) {
  return typeof ref === "string" ? ref : (ref?.id ?? null);
}

/**
 * Maps a Checkout Session and its line items to what the success page shows.
 * Shipping comes from `collected_information.shipping_details` (API 2025-03-31.basil and later);
 * only city/state are exposed because the session ID sits in the page URL.
 */
export function mapSessionToSummary(
  session: Stripe.Checkout.Session,
  lineItems: Stripe.LineItem[],
  catalog: readonly Product[] = products,
): OrderSummary {
  const index = indexCatalog(catalog);
  const shipping = session.collected_information?.shipping_details ?? null;
  const ref = idOf(session.payment_intent) ?? session.id;

  return {
    status: summaryStatus(session),
    orderRef: ref.slice(-8).toUpperCase(),
    createdAt: new Date(session.created * 1000).toISOString(),
    email: session.customer_details?.email ?? null,
    customerName: session.customer_details?.name ?? shipping?.name ?? null,
    shipTo: shipping
      ? {
          name: shipping.name ?? null,
          city: shipping.address?.city ?? null,
          state: shipping.address?.state ?? null,
        }
      : null,
    items: lineItems.map((li) => {
      const entry = li.price ? index.get(li.price.id) : undefined;
      return {
        name: entry?.name ?? li.description ?? "Item",
        variant: entry?.variant ?? null,
        quantity: li.quantity ?? 1,
        amountTotal: li.amount_subtotal,
      };
    }),
    subtotal: session.amount_subtotal ?? 0,
    shipping: session.total_details?.amount_shipping ?? 0,
    tax: session.total_details?.amount_tax ?? 0,
    discount: session.total_details?.amount_discount ?? 0,
    total: session.amount_total ?? 0,
    currency: session.currency ?? "usd",
  };
}
