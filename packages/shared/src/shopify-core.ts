import { z } from "zod";
import { normalizeHex, type Product } from "./catalog-core";
import { CheckoutError, parseCheckoutLines } from "./checkout-core";
import { colorSwatches, shopifyConfig } from "./site";

export const SHOP_SEARCH_MAX_LENGTH = 200;
export const shopifySearchSchema = z.string().trim().min(1).max(SHOP_SEARCH_MAX_LENGTH);
export const shopFiltersSchema = z.object({
  q: shopifySearchSchema.optional().catch(undefined),
  category: z
    .string()
    .max(200)
    .regex(/^[a-z0-9-]+$/i)
    .optional()
    .catch(undefined),
  // Left out for page 1; anything that is not a later page number means page 1.
  page: z
    .preprocess(
      (value) => (typeof value === "string" ? Number(value) : value),
      z.number().int().min(2),
    )
    .optional()
    .catch(undefined),
});
export type ShopFilters = z.infer<typeof shopFiltersSchema>;

export function resolveShopifyStoreConfig(value?: unknown) {
  const storeDomain =
    value === undefined
      ? shopifyConfig.storeDomain
      : typeof value === "string"
        ? value.trim().toLowerCase()
        : "";
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.myshopify\.com$/.test(storeDomain)) {
    throw new Error("SHOPIFY_STORE_DOMAIN must be a myshopify.com hostname without a URL or path.");
  }
  const storefrontDomain =
    storeDomain === shopifyConfig.storeDomain ? shopifyConfig.storefrontDomain : storeDomain;
  return {
    ...shopifyConfig,
    storeDomain,
    storefrontDomain,
    customerAccountUrl: `https://${storefrontDomain}/account`,
    adminUrl: `https://${storeDomain}/admin`,
  };
}

const pageInfoSchema = z.object({
  hasNextPage: z.boolean(),
  endCursor: z.string().nullable(),
});
const imageSchema = z.object({ url: z.url().startsWith("https://") });
const moneySchema = z.object({
  amount: z.string().regex(/^\d+(\.\d{1,2})?$/),
  currencyCode: z.string().regex(/^[A-Z]{3}$/),
});
export const shopifyVariantSchema = z.object({
  id: z.string().regex(/^gid:\/\/shopify\/ProductVariant\/\d+$/),
  availableForSale: z.boolean(),
  price: moneySchema,
  compareAtPrice: moneySchema.nullish(),
  selectedOptions: z.array(z.object({ name: z.string().min(1), value: z.string().min(1) })),
  image: imageSchema.nullable(),
});
export const shopifyProductSchema = z.object({
  id: z.string().regex(/^gid:\/\/shopify\/Product\/\d+$/),
  title: z.string().min(1),
  description: z.string(),
  updatedAt: z.iso.datetime({ offset: true }),
  category: z
    .object({
      id: z.string().regex(/^gid:\/\/shopify\/TaxonomyCategory\/[^\s/?#]+$/),
      name: z.string().trim().min(1),
    })
    .nullable(),
  featuredImage: imageSchema.nullable(),
  options: z
    .array(
      z.object({
        name: z.string(),
        optionValues: z.array(
          z.object({
            name: z.string(),
            swatch: z.object({ color: z.string().nullable() }).nullable(),
          }),
        ),
      }),
    )
    .optional(),
  variants: z.object({ nodes: z.array(shopifyVariantSchema), pageInfo: pageInfoSchema }),
});
export const shopifyCatalogPageSchema = z.object({
  products: z.object({ nodes: z.array(shopifyProductSchema), pageInfo: pageInfoSchema }),
});
export const shopifyVariantPageSchema = z.object({
  node: z.object({
    variants: z.object({ nodes: z.array(shopifyVariantSchema), pageInfo: pageInfoSchema }),
  }),
});
export type ShopifyProduct = z.infer<typeof shopifyProductSchema>;

const isColor = (name: string) => /^(color|colour)$/i.test(name);
const isDefault = (name: string, value: string) => name === "Title" && value === "Default Title";
const siteSwatches = new Map(
  Object.entries(colorSwatches).map(([name, hex]) => [name.toLowerCase(), hex]),
);

function cents(amount: string) {
  const [whole = "0", fraction = ""] = amount.split(".");
  const value = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(value)) throw new Error("Shopify returned an invalid price.");
  return value;
}

function compareAtCents(variant: z.infer<typeof shopifyVariantSchema>) {
  if (!variant.compareAtPrice) return undefined;
  const regular = cents(variant.compareAtPrice.amount);
  return variant.compareAtPrice.currencyCode === variant.price.currencyCode &&
    regular > cents(variant.price.amount)
    ? regular
    : undefined;
}

const UNCATEGORIZED_ID = "gid://shopify/TaxonomyCategory/na";

/** Adapts Shopify options to the existing color-card UI, keeping variant GIDs authoritative. */
export function buildShopifyCatalog(products: ShopifyProduct[]): Product[] {
  const currencies = new Set<string>();
  const catalog = products.flatMap((product): Product[] => {
    const category = product.category?.id === UNCATEGORIZED_ID ? null : product.category;
    const updatedAt = Date.parse(product.updatedAt);
    const colors = new Map<string, typeof product.variants.nodes>();
    for (const variant of product.variants.nodes) {
      currencies.add(variant.price.currencyCode);
      const color = variant.selectedOptions.find((option) => isColor(option.name))?.value ?? "";
      const group = colors.get(color);
      if (group) group.push(variant);
      else colors.set(color, [variant]);
    }
    return [...colors].map(([color, variants]): Product => {
      const options = variants.map((variant) => ({
        variant,
        remaining: variant.selectedOptions.filter(
          (option) => !isColor(option.name) && !isDefault(option.name, option.value),
        ),
      }));
      const optionNames = [...new Set(options.flatMap((o) => o.remaining.map((v) => v.name)))];
      const single = options.length === 1 && options[0]!.remaining.length === 0;
      const first = variants[0]!;
      const swatch = product.options
        ?.find((option) => isColor(option.name))
        ?.optionValues.find((value) => value.name === color)?.swatch;
      const base: Product = {
        id: color ? `${product.id}#${encodeURIComponent(color)}` : product.id,
        style: product.id,
        name: product.title,
        description: product.description,
        updatedAt,
        category,
        image: variants.find((v) => v.image)?.image?.url ?? product.featuredImage?.url,
        price: Math.min(...variants.map((v) => cents(v.price.amount))),
        currency: first.price.currencyCode,
        ...(color ? { color } : {}),
        colorHex:
          normalizeHex(swatch?.color ?? undefined) ??
          normalizeHex(siteSwatches.get(color.trim().toLowerCase())),
        soldOut: variants.every((v) => !v.availableForSale),
      };
      if (single) return { ...base, priceId: first.id, compareAtPrice: compareAtCents(first) };
      return {
        ...base,
        optionLabel: optionNames.length === 1 ? optionNames[0]! : "Options",
        variants: options.map(({ variant, remaining }) => ({
          priceId: variant.id,
          price: cents(variant.price.amount),
          compareAtPrice: compareAtCents(variant),
          soldOut: !variant.availableForSale,
          options: remaining.map(({ name, value }) => ({ name, value })),
          label:
            remaining.length === 1
              ? remaining[0]!.value
              : remaining.map((o) => `${o.name}: ${o.value}`).join(", ") || "Default",
        })),
      };
    });
  });
  if (currencies.size > 1) throw new Error("Shopify returned inconsistent catalog currencies.");
  return catalog;
}

export const shopifyCartSchema = z.object({
  cartCreate: z.object({
    cart: z
      .object({
        checkoutUrl: z.url(),
        lines: z.object({
          nodes: z.array(
            z.object({
              quantity: z.number().int().positive(),
              merchandise: z.object({ id: z.string() }),
            }),
          ),
          pageInfo: z.object({ hasNextPage: z.boolean() }),
        }),
      })
      .nullable(),
    userErrors: z.array(z.object({ message: z.string(), code: z.string().nullable() })),
    warnings: z.array(z.object({ code: z.string(), message: z.string() })),
  }),
});

export function shopifyCartInput(input: unknown, catalog: Product[]) {
  const lines = parseCheckoutLines(input, catalog);
  if (lines.some((line) => !/^gid:\/\/shopify\/ProductVariant\/\d+$/.test(line.priceId))) {
    throw new CheckoutError("Your cart contains an old item. Please remove it and try again.");
  }
  return {
    lines: lines.map(({ priceId, quantity }) => ({ merchandiseId: priceId, quantity })),
    buyerIdentity: { countryCode: shopifyConfig.country },
  };
}

/** Refuse partial/adjusted carts rather than checking out different quantities silently. */
export function shopifyCheckoutUrl(
  data: z.infer<typeof shopifyCartSchema>,
  requested: ReturnType<typeof shopifyCartInput>["lines"],
  config: Pick<
    ReturnType<typeof resolveShopifyStoreConfig>,
    "storeDomain" | "storefrontDomain"
  > = shopifyConfig,
) {
  const { cart, userErrors, warnings } = data.cartCreate;
  if (userErrors.length || warnings.length) {
    throw new CheckoutError(
      "Shopify couldn't accept your cart. An item may be unavailable or have limited stock. Please review your quantities and try again.",
    );
  }
  if (!cart || cart.lines.pageInfo.hasNextPage)
    throw new Error("Shopify returned an incomplete cart.");
  const actual = new Map<string, number>();
  for (const line of cart.lines.nodes) {
    actual.set(line.merchandise.id, (actual.get(line.merchandise.id) ?? 0) + line.quantity);
  }
  if (
    actual.size !== requested.length ||
    requested.some((line) => actual.get(line.merchandiseId) !== line.quantity)
  ) {
    throw new CheckoutError(
      "Your cart changed because an item has limited stock. Please review your quantities and try again.",
    );
  }
  const url = new URL(cart.checkoutUrl);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    ![config.storeDomain, config.storefrontDomain].some((host) => host === url.hostname)
  ) {
    throw new Error("Shopify returned an unexpected checkout destination.");
  }
  return url.href;
}
