/**
 * Pure logic for admin product editing (milestone 3): validated actions and the Stripe params
 * they turn into. Shared by the API (server) and the admin pages (types and limits only).
 *
 * Stripe model reminders: prices can't be edited, so a price change creates a new price (moving
 * the size label, stock and lookup key) and archives the old one. A product's default price
 * can't be archived, so the default moves first. Products the admin manages carry metadata
 * `shop` = "true" (listed) or "false" (hidden).
 */
import { z } from "zod";
import type Stripe from "stripe";
import { SHOP_FLAG_KEY } from "./catalog-core";

/** Stripe's minimum USD charge is $0.50. */
export const MIN_PRICE_CENTS = 50;
export const MAX_PRICE_CENTS = 1_000_000;
export const MAX_SIZES = 12;

export const TAX_CODES = {
  clothing: "txcd_30011000",
  general: "txcd_99999999",
} as const;
export type TaxCategory = keyof typeof TAX_CODES;

const REMAINING = "st_remaining_stock_quantity";
const TOTAL = "st_total_stock_quantity";

const name = z.string().trim().min(1, "Enter a name").max(100);
const description = z.string().trim().max(500);
const price = z.number().int().min(MIN_PRICE_CENTS, "Prices start at $0.50").max(MAX_PRICE_CENTS);
const sizeLabel = z.string().trim().min(1).max(12);
const stock = z.number().int().min(0).max(100_000).nullable();
const productId = z.string().regex(/^prod_[A-Za-z0-9]{1,100}$/);
const priceId = z.string().regex(/^price_[A-Za-z0-9]{1,100}$/);
const imageUrl = z
  .string()
  .trim()
  .max(2048)
  .url()
  .refine((u) => u.startsWith("https://"), "Photo links must start with https://")
  .nullable();
const itemKey = z.string().min(1).max(120);

export const catalogActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("createProduct"),
    name,
    description,
    imageUrl,
    taxCategory: z.enum(["clothing", "general"]),
    visible: z.boolean(),
    /** One entry per size; `label: null` for a one-size product (then exactly one entry). */
    sizes: z
      .array(z.object({ label: sizeLabel.nullable(), price, inStock: stock }))
      .min(1)
      .max(MAX_SIZES),
  }),
  z.object({
    action: z.literal("updateItem"),
    key: itemKey,
    name,
    description,
    visible: z.boolean(),
  }),
  z.object({ action: z.literal("updatePhoto"), productId, imageUrl }),
  z.object({ action: z.literal("addSize"), productId, label: sizeLabel, price, inStock: stock }),
  z.object({ action: z.literal("changePrice"), priceId, price }),
  z.object({ action: z.literal("retireSize"), priceId }),
]);
export type CatalogAction = z.infer<typeof catalogActionSchema>;

/** A one-size product has exactly one size with no label; sized products have unique labels. */
export function sizesProblem(sizes: { label: string | null }[]): string | null {
  const unlabeled = sizes.filter((s) => s.label === null).length;
  if (unlabeled && sizes.length > 1) return "A product with several sizes needs a label for each.";
  const labels = sizes.map((s) => s.label?.toUpperCase()).filter(Boolean);
  if (new Set(labels).size !== labels.length) return "Each size can only be listed once.";
  return null;
}

/** Stable lookup key for a size, so scripts/stock.sh can find it. */
export function lookupKeyFor(productIdValue: string, label: string | null) {
  const size = (label ?? "one")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${productIdValue.toLowerCase()}-${size || "size"}`;
}

const stockMetadata = (inStock: number | null): Record<string, string> =>
  inStock === null ? {} : { [REMAINING]: String(inStock), [TOTAL]: String(inStock) };

export function productCreateParams(
  a: Extract<CatalogAction, { action: "createProduct" }>,
): Stripe.ProductCreateParams {
  return {
    name: a.name,
    ...(a.description ? { description: a.description } : {}),
    ...(a.imageUrl ? { images: [a.imageUrl] } : {}),
    tax_code: TAX_CODES[a.taxCategory],
    metadata: { [SHOP_FLAG_KEY]: a.visible ? "true" : "false" },
  };
}

export function sizePriceParams(
  product: string,
  size: { label: string | null; price: number; inStock: number | null },
): Stripe.PriceCreateParams {
  return {
    product,
    currency: "usd",
    unit_amount: size.price,
    tax_behavior: "exclusive",
    lookup_key: lookupKeyFor(product, size.label),
    ...(size.label ? { nickname: size.label } : {}),
    metadata: { ...(size.label ? { variant: size.label } : {}), ...stockMetadata(size.inStock) },
  };
}

/** A new price for an existing size: same label, stock and lookup key, new amount. */
export function replacementPriceParams(
  old: Pick<Stripe.Price, "product" | "nickname" | "metadata" | "tax_behavior" | "lookup_key">,
  amount: number,
): Stripe.PriceCreateParams {
  const product = typeof old.product === "string" ? old.product : old.product.id;
  return {
    product,
    currency: "usd",
    unit_amount: amount,
    tax_behavior: old.tax_behavior === "inclusive" ? "inclusive" : "exclusive",
    ...(old.nickname ? { nickname: old.nickname } : {}),
    metadata: { ...old.metadata },
    ...(old.lookup_key ? { lookup_key: old.lookup_key, transfer_lookup_key: true } : {}),
  };
}

/** Item-level fields apply to every color of the item. */
export function itemUpdateParams(
  a: Extract<CatalogAction, { action: "updateItem" }>,
): Stripe.ProductUpdateParams {
  return {
    name: a.name,
    description: a.description || "",
    metadata: { [SHOP_FLAG_KEY]: a.visible ? "true" : "false" },
  };
}

/** Whether a product is managed by the admin (listed or hidden in the shop). */
export const isManagedProduct = (p: { metadata?: Stripe.Metadata | null }) =>
  p.metadata?.[SHOP_FLAG_KEY] === "true" || p.metadata?.[SHOP_FLAG_KEY] === "false";
