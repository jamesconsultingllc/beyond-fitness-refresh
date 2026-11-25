/** Server-only: the admin Inventory API (list + update stock in Stripe). */
import type Stripe from "stripe";
import {
  buildInventoryRows,
  stockUpdateParams,
  stockUpdateSchema,
  type InventoryRow,
} from "./admin-inventory-core";
import { requireAdmin } from "./admin-auth.server";
import { invalidateCatalog } from "./catalog.server";
import { getStripe, isMissingResource } from "./stripe.server";

type StripeLike = {
  products: Pick<Stripe["products"], "list">;
  prices: Pick<Stripe["prices"], "list" | "retrieve" | "update">;
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

/**
 * Admin-facing explanation of a Stripe failure. Only admins (behind Access) see this, so key
 * problems are spelled out; Stripe's own message names the missing permission and masks the key.
 */
export function adminStripeErrorMessage(error: unknown): string {
  const e = error as { type?: string; statusCode?: number; message?: string } | null;
  if (e?.type === "StripePermissionError" || e?.statusCode === 403) {
    return `The shop's Stripe key is missing a permission for this action (the Inventory page needs Prices: Write and Products: Read). Stripe said: ${e?.message ?? "permission denied"}`;
  }
  if (e?.message === "STRIPE_SECRET_KEY is not configured") {
    return "This deployment has no Stripe key. Set STRIPE_SECRET_KEY in its Cloudflare variables and secrets.";
  }
  if (e?.type === "StripeAuthenticationError" || e?.statusCode === 401) {
    return "The shop's Stripe key was rejected (revoked, rolled or mistyped). Update STRIPE_SECRET_KEY on this deployment.";
  }
  return "Stripe is unavailable right now. Try again in a moment.";
}

export async function listInventory(stripe: StripeLike): Promise<InventoryRow[]> {
  const [products, prices] = await Promise.all([
    stripe.products.list({ active: true, limit: 100 }).autoPagingToArray({ limit: 1000 }),
    stripe.prices.list({ limit: 100 }).autoPagingToArray({ limit: 1000 }),
  ]);
  return buildInventoryRows(products, prices);
}

export async function updateInventory(
  stripe: StripeLike,
  body: unknown,
): Promise<{ row: InventoryRow } | { error: string; status: number }> {
  const parsed = stockUpdateSchema.safeParse(body);
  if (!parsed.success) return { error: "Enter a whole number of 0 or more.", status: 400 };
  const update = parsed.data;

  let price: Stripe.Price;
  try {
    price = await stripe.prices.retrieve(update.priceId, { expand: ["product"] });
  } catch (error) {
    if (isMissingResource(error)) return { error: "That item no longer exists.", status: 404 };
    throw error;
  }
  // Only shop products can be edited here (the key may see other Stripe products).
  const product = price.product as Stripe.Product | Stripe.DeletedProduct;
  const rowBefore = buildInventoryRows("deleted" in product ? [] : [product], [price])[0];
  if (!rowBefore) return { error: "That item isn't in the shop.", status: 404 };

  const defaultPrice = "deleted" in product ? null : product.default_price;
  const isDefault =
    (typeof defaultPrice === "string" ? defaultPrice : defaultPrice?.id) === price.id;
  const updated = await stripe.prices.update(
    update.priceId,
    stockUpdateParams(update, { total: rowBefore.total, isDefault }),
  );
  invalidateCatalog();
  const row = buildInventoryRows(
    [product as Stripe.Product],
    [{ ...updated, product: product.id }],
  )[0];
  return { row: row ?? { ...rowBefore, inStock: update.inStock } };
}

/** GET /api/admin/inventory and PUT /api/admin/inventory. */
export async function handleInventory(
  request: Request,
  deps: { stripe?: StripeLike; auth?: typeof requireAdmin } = {},
): Promise<Response> {
  const user = await (deps.auth ?? requireAdmin)(request);
  if (user instanceof Response) return user;
  try {
    // Inside the try: a missing key must answer with JSON, not crash the request.
    const stripe = deps.stripe ?? getStripe();
    if (request.method === "GET") {
      return json({ user: user.email, rows: await listInventory(stripe) });
    }
    if (request.method === "PUT") {
      const body = await request.json().catch(() => null);
      const result = await updateInventory(stripe, body);
      if ("error" in result) return json({ error: result.error }, result.status);
      console.log(
        JSON.stringify({
          msg: "admin stock update",
          by: user.email,
          priceId: result.row.priceId,
          inStock: result.row.inStock,
        }),
      );
      return json(result);
    }
    return json({ error: "Method not allowed" }, 405);
  } catch (error) {
    console.error("admin inventory failed", error);
    return json({ error: adminStripeErrorMessage(error) }, 502);
  }
}
