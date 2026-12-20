/**
 * The store catalog, built from Stripe (the source of truth for products, prices and stock).
 * Pure mapping only; ./catalog.server.ts fetches from Stripe and ./catalog.ts exposes it to the UI.
 *
 * A Stripe Product appears in the shop when it is active and has metadata `shop: "true"`.
 * Each of its one-time USD Prices is a buyable option; a Price with metadata `variant`
 * (or a nickname) is a size/option. Optional metadata `sort` orders products and variants.
 *
 * Colors: each color is its own Stripe Product (own photos, sizes and stock). Products that
 * share metadata `style` (a slug, e.g. "bpf-training-tee") are one item in the shop with a
 * color picker; `color` names the color ("White") and optional `color_hex` ("#ffffff") sets the
 * swatch. The product's `name` is the style's name ("BPF Training Tee"), without the color.
 */
import type Stripe from "stripe";

export type ProductVariant = {
  /** Shown in the size/option selector, e.g. "M". */
  label: string;
  /** Shopify variant GID; historical Stripe catalogs use Price IDs in this same UI contract. */
  priceId: string;
  /** Display price in cents. */
  price: number;
  /** Regular display price in cents, when greater than the actual price. */
  compareAtPrice?: number | undefined;
  soldOut?: boolean;
  /** Independent Shopify option selections, excluding color and the default title. */
  options?: { name: string; value: string }[];
};

export type Product = {
  /** Catalog entry ID (a Shopify product/color combination, or a legacy Stripe Product ID). */
  id: string;
  name: string;
  description: string;
  /** Shopify product revision time in milliseconds, shared by every color. */
  updatedAt?: number;
  /** Shopify taxonomy ID and localized label; null for unassigned products, absent on legacy data. */
  category?: { id: string; name: string } | null;
  image?: string | undefined;
  /** Display price in cents (the lowest option's price). Stripe charges per Price at checkout. */
  price: number;
  /** Regular display price in cents for a product without variant choices. */
  compareAtPrice?: number | undefined;
  currency?: string;
  /** Label for the variant selector, derived from Shopify option names. */
  optionLabel?: string;
  /** Purchasable variant identifier for products without options. */
  priceId?: string | undefined;
  variants?: ProductVariant[] | undefined;
  soldOut?: boolean;
  /** Shopify Product GID or legacy style slug shared by the colors of one item. */
  style?: string | undefined;
  /** Color name (metadata `color`), e.g. "White". */
  color?: string | undefined;
  /** Swatch color, "#rrggbb": Shopify's swatch or the site palette (legacy: metadata `color_hex`). */
  colorHex?: string | undefined;
};

/** Colors of one item, shown as one card in the shop. A product without a style is its own. */
export type ShopStyle = {
  /** The style slug, or the product ID for a product on its own. */
  key: string;
  name: string;
  products: Product[];
};

export function defaultStyleProduct(style: ShopStyle, color?: string) {
  return (
    style.products.find((product) => product.color === color) ??
    style.products.find((product) => !product.soldOut) ??
    style.products[0]!
  );
}

function isNewer(candidate: ShopStyle, current: ShopStyle) {
  const revision = candidate.products[0]?.updatedAt;
  const previous = current.products[0]?.updatedAt;
  return revision !== undefined && (previous === undefined || revision > previous);
}

/** Search ranks whole products. Colors can be renamed, added or removed between reads. */
export function reconcileCatalogRows(
  rows: readonly Product[],
  catalog: readonly Product[],
  source: "refresh" | "cached" = "refresh",
) {
  const products = new Map(groupByStyle(catalog).map((style) => [style.key, style]));
  return groupByStyle(rows).flatMap((style) => {
    const current = products.get(style.key);
    if (!current) return source === "refresh" ? [] : style.products;
    // On a tie only a fresh read takes precedence over the search.
    if (source === "refresh") return isNewer(style, current) ? style.products : current.products;
    return isNewer(current, style) ? current.products : style.products;
  });
}

/** Replace newer known revisions while retaining full-catalog membership and order. */
export function reconcileCatalogSnapshot(
  catalog: Product[],
  updates: readonly (readonly Product[])[],
): Product[] {
  if (!updates.length) return catalog;
  const styles = new Map(groupByStyle(catalog).map((style) => [style.key, style]));
  let changed = false;
  for (const snapshot of updates) {
    for (const style of groupByStyle(snapshot)) {
      const previous = styles.get(style.key);
      if (previous && isNewer(style, previous)) {
        styles.set(style.key, style);
        changed = true;
      }
    }
  }
  return changed ? [...styles.values()].flatMap((style) => style.products) : catalog;
}

/** Metadata flag that puts a Stripe Product in the shop. */
export const SHOP_FLAG_KEY = "shop";
export const STYLE_KEY = "style";
export const COLOR_KEY = "color";
export const COLOR_HEX_KEY = "color_hex";
const STOCK_REMAINING_KEY = "st_remaining_stock_quantity";

type StripeProductLike = Pick<
  Stripe.Product,
  "id" | "active" | "name" | "description" | "images" | "metadata"
> &
  Partial<Pick<Stripe.Product, "created">>;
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

const clean = (v: string | undefined) => v?.trim() || undefined;

/** "#fff" / "ffffff" → "#ffffff"-style string, or undefined when it isn't a hex color. */
export function normalizeHex(raw: string | undefined) {
  const v = raw?.trim().replace(/^#/, "");
  if (!v || !/^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v)) return undefined;
  return `#${v.toLowerCase()}`;
}

/** "BPF Training Tee – White" for colored products, plain name otherwise. */
export function productLabel(p: Pick<Product, "name" | "color">) {
  return p.color ? `${p.name} – ${p.color}` : p.name;
}

/** A stable product-level URL; color remains a separate selection. */
export function productRouteId(product: Pick<Product, "id" | "style">) {
  return (product.style ?? product.id).replace(/^gid:\/\/shopify\/Product\//, "");
}

/** Groups the catalog by style, keeping catalog order (first color decides the position). */
export function groupByStyle(catalog: readonly Product[]): ShopStyle[] {
  const groups = new Map<string, ShopStyle>();
  for (const p of catalog) {
    const key = p.style ?? p.id;
    const group = groups.get(key);
    if (group) group.products.push(p);
    else groups.set(key, { key, name: p.name, products: [p] });
  }
  return [...groups.values()];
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
        // Same name (colors of one item): oldest first, so the original color leads.
        (a, b) => a.name.localeCompare(b.name) || (a.created ?? 0) - (b.created ?? 0),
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
      style: clean(p.metadata?.[STYLE_KEY]),
      color: clean(p.metadata?.[COLOR_KEY]),
      colorHex: normalizeHex(p.metadata?.[COLOR_HEX_KEY]),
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
