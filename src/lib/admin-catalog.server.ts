/** Server-only: admin product editing (POST /api/admin/catalog), applied to Stripe. */
import type Stripe from "stripe";
import {
  catalogActionSchema,
  colorMetadata,
  colorsProblem,
  styleSlugFor,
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
import { COLOR_KEY, SHOP_FLAG_KEY, STYLE_KEY } from "./catalog-core";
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

/** All active managed products (to find an item's colors and the styles in use). */
/** createProduct with several colors: one Stripe product per color, grouped by `style`. */
async function createInColors(
  stripe: CatalogStripe,
  action: Extract<CatalogAction, { action: "createProduct" }>,
  colors: NonNullable<Extract<CatalogAction, { action: "createProduct" }>["colors"]>,
) {
  const problem = colorsProblem(colors, action.sizes.length);
  if (problem) throw new CatalogError(problem);
  const all = await managedProducts(stripe);
  const style = styleSlugFor(
    action.name,
    all.map((p) => p.metadata?.[STYLE_KEY]).filter((v): v is string => Boolean(v)),
  );
  const created: string[] = [];
  for (const c of colors) {
    try {
      const base = productCreateParams({ ...action, imageUrl: c.imageUrl });
      const product = await stripe.products.create({
        ...base,
        metadata: { ...base.metadata, [STYLE_KEY]: style, ...colorMetadata(c.color, c.colorHex) },
      });
      for (const [i, size] of action.sizes.entries()) {
        await stripe.prices.create(
          sizePriceParams(product.id, { ...size, inStock: c.stock[i] ?? null }),
        );
      }
      created.push(c.color);
    } catch (error) {
      if (!created.length) throw error;
      console.error("createProduct color failed", error);
      const left = colors.slice(created.length).map((x) => x.color);
      throw new CatalogError(
        `Created ${created.join(", ")}, but ${left.join(", ")} failed. Open the product and use Add color for the rest.`,
        502,
      );
    }
  }
  return { key: style };
}

async function managedProducts(stripe: CatalogStripe) {
  const all = await stripe.products
    .list({ active: true, limit: 100 })
    .autoPagingToArray({ limit: 1000 });
  return all.filter(isManagedProduct);
}

const sameColor = (a: string | undefined, b: string) =>
  (a ?? "").trim().toLowerCase() === b.trim().toLowerCase();

/** Sizes to copy to a new color: active prices plus sold-out (archived at stock 0) ones. */
async function sizesToCopy(stripe: CatalogStripe, product: string) {
  const prices = await stripe.prices
    .list({ product, limit: 100 })
    .autoPagingToArray({ limit: 200 });
  return prices.filter(
    (p) =>
      p.type === "one_time" &&
      p.currency === "usd" &&
      p.unit_amount !== null &&
      (p.active || p.metadata?.["st_remaining_stock_quantity"] === "0"),
  );
}

export async function applyCatalogAction(
  stripe: CatalogStripe,
  action: CatalogAction,
): Promise<{ key: string } | { ok: true }> {
  switch (action.action) {
    case "createProduct": {
      const problem = sizesProblem(action.sizes);
      if (problem) throw new CatalogError(problem);
      if (action.colors?.length) return createInColors(stripe, action, action.colors);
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

    case "addColor": {
      const source = await managedProduct(stripe, action.sourceProductId);
      const all = await managedProducts(stripe);
      let style = source.metadata?.[STYLE_KEY]?.trim() || null;
      if (!style) {
        // First extra color: the existing product becomes the item's first color.
        if (!action.sourceColor && !source.metadata?.[COLOR_KEY]) {
          throw new CatalogError("Name the current color first (for example White).");
        }
        style = styleSlugFor(
          source.name,
          all.map((p) => p.metadata?.[STYLE_KEY]).filter((v): v is string => Boolean(v)),
        );
        await stripe.products.update(source.id, {
          metadata: {
            [STYLE_KEY]: style,
            ...(action.sourceColor ? colorMetadata(action.sourceColor, action.sourceColorHex) : {}),
          },
        });
      }
      const siblings = all.filter((p) => p.metadata?.[STYLE_KEY] === style || p.id === source.id);
      const sourceColor = action.sourceColor ?? source.metadata?.[COLOR_KEY];
      if (
        siblings.some(
          (p) => p.id !== source.id && sameColor(p.metadata?.[COLOR_KEY], action.color),
        ) ||
        sameColor(sourceColor, action.color)
      ) {
        throw new CatalogError(`This product already has ${action.color}.`);
      }
      const sizes = await sizesToCopy(stripe, source.id);
      if (!sizes.length) throw new CatalogError("This product has no sizes to copy.");
      const taxCode = typeof source.tax_code === "string" ? source.tax_code : source.tax_code?.id;
      const product = await stripe.products.create({
        name: source.name,
        ...(source.description ? { description: source.description } : {}),
        ...(taxCode ? { tax_code: taxCode } : {}),
        ...(action.imageUrl ? { images: [action.imageUrl] } : {}),
        metadata: {
          [SHOP_FLAG_KEY]: source.metadata?.[SHOP_FLAG_KEY] ?? "false",
          ...(source.metadata?.["sort"] ? { sort: source.metadata["sort"] } : {}),
          [STYLE_KEY]: style,
          ...colorMetadata(action.color, action.colorHex),
        },
      });
      // Stock starts at 0 (sold out) so nothing sells before it's counted.
      for (const p of sizes) {
        const label = p.metadata?.["variant"] || p.nickname || null;
        await stripe.prices.create(
          sizePriceParams(product.id, { label, price: p.unit_amount!, inStock: 0 }),
        );
      }
      return { key: style };
    }

    case "updateColor": {
      const product = await managedProduct(stripe, action.productId);
      const style = product.metadata?.[STYLE_KEY];
      if (style) {
        const siblings = (await managedProducts(stripe)).filter(
          (p) => p.metadata?.[STYLE_KEY] === style && p.id !== product.id,
        );
        if (siblings.some((p) => sameColor(p.metadata?.[COLOR_KEY], action.color))) {
          throw new CatalogError(`This product already has ${action.color}.`);
        }
      }
      await stripe.products.update(product.id, {
        metadata: colorMetadata(action.color, action.colorHex),
      });
      return { ok: true };
    }

    case "moveColor": {
      const product = await managedProduct(stripe, action.productId);
      if (action.toStyle === null) {
        await stripe.products.update(product.id, { metadata: { [STYLE_KEY]: "" } });
        return { key: product.id };
      }
      if (product.metadata?.[STYLE_KEY] === action.toStyle) return { key: action.toStyle };
      const color = product.metadata?.[COLOR_KEY];
      if (!color) throw new CatalogError("Give this product a color name before moving it.");
      const target = (await managedProducts(stripe)).filter(
        (p) => p.metadata?.[STYLE_KEY] === action.toStyle && p.id !== product.id,
      );
      if (!target.length) throw new CatalogError("That item no longer exists.", 404);
      if (target.some((p) => sameColor(p.metadata?.[COLOR_KEY], color))) {
        throw new CatalogError(`That item already has ${color}.`);
      }
      // Take on the item's name and description so labels match its other colors.
      await stripe.products.update(product.id, {
        name: target[0]!.name,
        description: target[0]!.description ?? "",
        metadata: { [STYLE_KEY]: action.toStyle },
      });
      return { key: action.toStyle };
    }

    case "archiveProduct": {
      await managedProduct(stripe, action.productId);
      await stripe.products.update(action.productId, { active: false });
      return { ok: true };
    }

    case "archiveItem": {
      const products = await itemProducts(stripe, action.key);
      for (const p of products) await stripe.products.update(p.id, { active: false });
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
