/** Server-only: admin product editing (POST /api/admin/catalog), applied to Stripe. */
import type Stripe from "stripe";
import {
  catalogActionSchema,
  isManagedProduct,
  itemUpdateParams,
  productCreateParams,
  replacementPriceParams,
  sizePriceParams,
  sizesProblem,
  type CatalogAction,
} from "./admin-catalog-core";
import { requireAdmin } from "./admin-auth.server";
import { adminStripeErrorMessage } from "./admin-inventory.server";
import { invalidateCatalog } from "./catalog.server";
import { STYLE_KEY } from "./catalog-core";
import { getStripe, isMissingResource } from "./stripe.server";

export type CatalogStripe = {
  products: Pick<Stripe["products"], "create" | "update" | "retrieve" | "list">;
  prices: Pick<Stripe["prices"], "create" | "update" | "retrieve" | "list">;
};

export class CatalogError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

const idOf = (ref: string | { id: string } | null | undefined) =>
  typeof ref === "string" ? ref : (ref?.id ?? null);

/** A product the admin may edit, or a CatalogError. */
async function managedProduct(stripe: CatalogStripe, id: string): Promise<Stripe.Product> {
  let product: Stripe.Product;
  try {
    product = await stripe.products.retrieve(id);
  } catch (error) {
    if (isMissingResource(error)) throw new CatalogError("That product no longer exists.", 404);
    throw error;
  }
  if (!product.active || !isManagedProduct(product)) {
    throw new CatalogError("That product isn't managed by the shop admin.", 404);
  }
  return product;
}

async function managedPrice(stripe: CatalogStripe, id: string) {
  let price: Stripe.Price;
  try {
    price = await stripe.prices.retrieve(id);
  } catch (error) {
    if (isMissingResource(error)) throw new CatalogError("That size no longer exists.", 404);
    throw error;
  }
  const product = await managedProduct(stripe, idOf(price.product)!);
  return { price, product };
}

/** Every product of an item: its colors sharing `style`, or the single product. */
async function itemProducts(stripe: CatalogStripe, key: string): Promise<Stripe.Product[]> {
  if (key.startsWith("prod_")) return [await managedProduct(stripe, key)];
  const all = await stripe.products.list({ active: true, limit: 100 }).autoPagingToArray({
    limit: 1000,
  });
  const products = all.filter((p) => p.metadata?.[STYLE_KEY] === key && isManagedProduct(p));
  if (!products.length) throw new CatalogError("That item no longer exists.", 404);
  return products;
}

async function activePricesOf(stripe: CatalogStripe, product: string) {
  return stripe.prices
    .list({ product, active: true, limit: 100 })
    .autoPagingToArray({ limit: 200 });
}

export async function applyCatalogAction(
  stripe: CatalogStripe,
  action: CatalogAction,
): Promise<{ key: string } | { ok: true }> {
  switch (action.action) {
    case "createProduct": {
      const problem = sizesProblem(action.sizes);
      if (problem) throw new CatalogError(problem);
      const product = await stripe.products.create(productCreateParams(action));
      for (const size of action.sizes) {
        await stripe.prices.create(sizePriceParams(product.id, size));
      }
      return { key: product.id };
    }

    case "updateItem": {
      const products = await itemProducts(stripe, action.key);
      for (const p of products) await stripe.products.update(p.id, itemUpdateParams(action));
      return { ok: true };
    }

    case "updatePhoto": {
      await managedProduct(stripe, action.productId);
      await stripe.products.update(action.productId, {
        images: action.imageUrl ? [action.imageUrl] : [],
      });
      return { ok: true };
    }

    case "addSize": {
      await managedProduct(stripe, action.productId);
      const existing = await activePricesOf(stripe, action.productId);
      const taken = existing.map((p) =>
        (p.metadata?.["variant"] || p.nickname || "").toUpperCase(),
      );
      if (taken.includes(action.label.toUpperCase())) {
        throw new CatalogError(`Size ${action.label} already exists.`);
      }
      if (existing.some((p) => !(p.metadata?.["variant"] || p.nickname))) {
        throw new CatalogError(
          "This is a one-size product. Create a new product to sell it in sizes.",
        );
      }
      await stripe.prices.create(sizePriceParams(action.productId, action));
      return { ok: true };
    }

    case "changePrice": {
      const { price, product } = await managedPrice(stripe, action.priceId);
      if (!price.active && price.metadata?.["st_remaining_stock_quantity"] !== "0") {
        throw new CatalogError("That size was retired.");
      }
      if (price.unit_amount === action.price) return { ok: true };
      const replacement = await stripe.prices.create(replacementPriceParams(price, action.price));
      // A sold-out (archived) size stays archived at its new price.
      if (!price.active) await stripe.prices.update(replacement.id, { active: false });
      if (idOf(product.default_price) === price.id) {
        await stripe.products.update(product.id, { default_price: replacement.id });
      }
      if (price.active) await stripe.prices.update(price.id, { active: false });
      return { ok: true };
    }

    case "retireSize": {
      const { price, product } = await managedPrice(stripe, action.priceId);
      const others = (await activePricesOf(stripe, product.id)).filter((p) => p.id !== price.id);
      if (!others.length) {
        throw new CatalogError(
          "A product needs at least one size. Hide the product instead of retiring its last size.",
        );
      }
      if (idOf(product.default_price) === price.id) {
        await stripe.products.update(product.id, { default_price: others[0]!.id });
      }
      if (price.active) await stripe.prices.update(price.id, { active: false });
      // Clear its stock so it doesn't linger as "sold out" in the shop and admin.
      await stripe.prices.update(price.id, {
        metadata: { st_remaining_stock_quantity: "", st_total_stock_quantity: "" },
      });
      return { ok: true };
    }
  }
}

/** POST /api/admin/catalog. */
export async function handleCatalog(
  request: Request,
  deps: { stripe?: CatalogStripe; auth?: typeof requireAdmin } = {},
): Promise<Response> {
  const user = await (deps.auth ?? requireAdmin)(request);
  if (user instanceof Response) return user;
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const parsed = catalogActionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const field = issue?.path.filter((p) => typeof p === "string").join(" ") || "form";
    return json({ error: `Check the ${field}: ${issue?.message ?? "invalid value"}` }, 400);
  }
  try {
    const stripe = deps.stripe ?? getStripe();
    const result = await applyCatalogAction(stripe, parsed.data);
    invalidateCatalog();
    console.log(
      JSON.stringify({ msg: "admin catalog", by: user.email, action: parsed.data.action }),
    );
    return json(result);
  } catch (error) {
    if (error instanceof CatalogError) return json({ error: error.message }, error.status);
    console.error("admin catalog failed", error);
    return json({ error: adminStripeErrorMessage(error) }, 502);
  }
}
