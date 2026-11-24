/**
 * The store catalog, built from Stripe (the source of truth for products, prices and stock).
 * Pure mapping only; ./catalog.server.ts fetches from Stripe and ./catalog.ts exposes it to the UI.
 *
 * A Stripe Product appears in the shop when it is active and has metadata `shop: "true"`.
 * Each of its one-time USD Prices is a buyable option; a Price with metadata `variant`
 * (or a nickname) is a size/option. Optional metadata `sort` orders products and variants.
 */
import type Stripe from "stripe";

export type ProductVariant = {
  /** Shown in the size/option selector, e.g. "M". */
  label: string;
  /** Stripe Price ID for this variant. */
  priceId: string;
  /** Display price in cents. */
  price: number;
  soldOut?: boolean;
};

export type Product = {
  /** Stripe Product ID. */
  id: string;
  name: string;
  description: string;
  image?: string | undefined;
  /** Display price in cents (the lowest option's price). Stripe charges per Price at checkout. */
  price: number;
  /** Stripe Price ID for products without variants. */
  priceId?: string | undefined;
  variants?: ProductVariant[] | undefined;
  soldOut?: boolean;
};

/** Metadata flag that puts a Stripe Product in the shop. */
export const SHOP_FLAG_KEY = "shop";
const STOCK_REMAINING_KEY = "st_remaining_stock_quantity";

type StripeProductLike = Pick<
  Stripe.Product,
  "id" | "active" | "name" | "description" | "images" | "metadata"
>;
type StripePriceLike = Pick<
  Stripe.Price,
  "id" | "active" | "product" | "unit_amount" | "currency" | "type" | "nickname" | "metadata"
>;

const SIZE_ORDER = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "2XL", "3XL"];

function sortValue(metadata: Stripe.Metadata | null | undefined): number | null {
  const raw = metadata?.["sort"];
  if (raw === undefined || raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

function bySortThen<T>(
  meta: (x: T) => Stripe.Metadata | null | undefined,
  fallback: (a: T, b: T) => number,
) {
  return (a: T, b: T) => {
    const sa = sortValue(meta(a));
    const sb = sortValue(meta(b));
    if (sa !== null && sb !== null && sa !== sb) return sa - sb;
    if (sa !== null && sb === null) return -1;
    if (sa === null && sb !== null) return 1;
    return fallback(a, b);
  };
}

function sizeRank(label: string) {
  const i = SIZE_ORDER.indexOf(label.toUpperCase());
  return i === -1 ? SIZE_ORDER.length : i;
}

function stockIsZero(price: StripePriceLike) {
  const raw = price.metadata?.[STOCK_REMAINING_KEY];
  return raw !== undefined && /^\s*-?\d+\s*$/.test(raw) && Number.parseInt(raw, 10) <= 0;
}

/**
 * Builds the shop catalog. Archived prices are hidden, except ones archived because they sold
 * out (stock 0), which stay listed as sold out. Products with no usable price are left out.
 */
export function buildCatalog(
  stripeProducts: StripeProductLike[],
  stripePrices: StripePriceLike[],
): Product[] {
  const pricesByProduct = new Map<string, StripePriceLike[]>();
  for (const price of stripePrices) {
    const productId = typeof price.product === "string" ? price.product : price.product.id;
    if (price.type !== "one_time" || price.currency !== "usd" || price.unit_amount === null)
      continue;
    if (!price.active && !stockIsZero(price)) continue;
    pricesByProduct.set(productId, [...(pricesByProduct.get(productId) ?? []), price]);
  }

  const visible = stripeProducts
    .filter((p) => p.active && p.metadata?.[SHOP_FLAG_KEY] === "true")
    .sort(
      bySortThen(
        (p) => p.metadata,
        (a, b) => a.name.localeCompare(b.name),
      ),
    );

  return visible.flatMap((p): Product[] => {
    const prices = pricesByProduct.get(p.id) ?? [];
    if (!prices.length) return [];
    const options = prices
      .map((price) => ({
        price,
        label: (price.metadata?.["variant"] || price.nickname || "").trim(),
        soldOut: !price.active || stockIsZero(price),
      }))
      .sort(
        bySortThen(
          (o) => o.price.metadata,
          (a, b) => sizeRank(a.label) - sizeRank(b.label) || a.label.localeCompare(b.label),
        ),
      );

    const base = {
      id: p.id,
      name: p.name,
      description: p.description ?? "",
      image: p.images?.[0],
      price: Math.min(...options.map((o) => o.price.unit_amount!)),
    };
    const single = options.length === 1 && !options[0]!.label;
    if (single) {
      const only = options[0]!;
      return [{ ...base, priceId: only.price.id, soldOut: only.soldOut }];
    }
    const variants = options.map((o, i) => ({
      label: o.label || `Option ${i + 1}`,
      priceId: o.price.id,
      price: o.price.unit_amount!,
      soldOut: o.soldOut,
    }));
    return [{ ...base, variants, soldOut: variants.every((v) => v.soldOut) }];
  });
}

/** Every Price ID a customer may buy from this catalog (the checkout allowlist). */
export function catalogPriceIds(catalog: readonly Product[]) {
  return new Set(
    catalog.flatMap((p) => (p.variants?.length ? p.variants.map((v) => v.priceId) : [p.priceId!])),
  );
}
