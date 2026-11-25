/**
 * Pure logic for the admin Inventory page: Stripe products/prices → rows, and validated stock
 * edits → Stripe price updates. Shared by the API (server) and the page (types only).
 */
import { z } from "zod";
import type Stripe from "stripe";
import { COLOR_HEX_KEY, COLOR_KEY, SHOP_FLAG_KEY, STYLE_KEY, normalizeHex } from "./catalog-core";
import { inventoryConfig } from "./site";

const REMAINING = "st_remaining_stock_quantity";
const TOTAL = "st_total_stock_quantity";

export type StockStatus = "available" | "low" | "sold_out" | "untracked";

export type InventoryRow = {
  productId: string;
  productName: string;
  priceId: string;
  /** Size / option label, or null for single-price products. */
  variant: string | null;
  /** Cents. */
  price: number;
  active: boolean;
  /** null = not tracked (unlimited). */
  inStock: number | null;
  total: number | null;
  status: StockStatus;
  /** Style slug shared by an item's colors (metadata `style`), if any. */
  style: string | null;
  /** Color name (metadata `color`), if any. */
  color: string | null;
  colorHex: string | null;
  /** The product's first photo. */
  image: string | null;
  /** Listed in the shop (metadata shop=true) or hidden (shop=false). */
  visible: boolean;
  description: string;
};

type ProductLike = Pick<Stripe.Product, "id" | "active" | "name" | "metadata"> &
  Partial<Pick<Stripe.Product, "description">> &
  Partial<Pick<Stripe.Product, "images">>;
type PriceLike = Pick<
  Stripe.Price,
  "id" | "active" | "product" | "unit_amount" | "currency" | "type" | "nickname" | "metadata"
>;

const intOrNull = (raw: string | undefined) =>
  raw !== undefined && /^\s*-?\d+\s*$/.test(raw) ? Math.max(0, Number.parseInt(raw, 10)) : null;

export function stockStatus(
  inStock: number | null,
  lowThreshold = inventoryConfig.lowStockThreshold,
): StockStatus {
  if (inStock === null) return "untracked";
  if (inStock === 0) return "sold_out";
  return inStock <= lowThreshold ? "low" : "available";
}

const SIZE_ORDER = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "2XL", "3XL"];
const sizeRank = (v: string | null) => {
  const i = v ? SIZE_ORDER.indexOf(v.toUpperCase()) : -1;
  return i === -1 ? SIZE_ORDER.length : i;
};

/**
 * Inventory rows for every shop product (metadata shop=true): its one-time USD prices,
 * including archived ones that sold out (stock 0) so they can be restocked. Other archived
 * prices (retired sizes, old prices) are left out.
 */
export function buildInventoryRows(products: ProductLike[], prices: PriceLike[]): InventoryRow[] {
  const shop = new Map(
    products
      // Listed (shop=true) and hidden (shop=false) products are both managed here.
      .filter(
        (p) =>
          p.active &&
          (p.metadata?.[SHOP_FLAG_KEY] === "true" || p.metadata?.[SHOP_FLAG_KEY] === "false"),
      )
      .map((p) => [p.id, p]),
  );
  const rows: InventoryRow[] = [];
  for (const price of prices) {
    const productId = typeof price.product === "string" ? price.product : price.product.id;
    const product = shop.get(productId);
    if (!product || price.type !== "one_time" || price.currency !== "usd") continue;
    if (price.unit_amount === null) continue;
    const inStock = intOrNull(price.metadata?.[REMAINING]);
    if (!price.active && inStock !== 0) continue;
    const variant = (price.metadata?.["variant"] || price.nickname || "").trim() || null;
    rows.push({
      productId,
      productName: product.name,
      style: product.metadata?.[STYLE_KEY]?.trim() || null,
      color: product.metadata?.[COLOR_KEY]?.trim() || null,
      colorHex: normalizeHex(product.metadata?.[COLOR_HEX_KEY]) ?? null,
      image: product.images?.[0] ?? null,
      visible: product.metadata?.[SHOP_FLAG_KEY] === "true",
      description: product.description ?? "",
      priceId: price.id,
      variant,
      price: price.unit_amount,
      active: price.active,
      inStock,
      total: intOrNull(price.metadata?.[TOTAL]),
      status: stockStatus(inStock),
    });
  }
  return rows.sort(
    (a, b) =>
      a.productName.localeCompare(b.productName) ||
      (a.color ?? "").localeCompare(b.color ?? "") ||
      sizeRank(a.variant) - sizeRank(b.variant) ||
      (a.variant ?? "").localeCompare(b.variant ?? ""),
  );
}

/** Body of PUT /api/admin/inventory. `inStock: null` stops tracking (unlimited). */
export const stockUpdateSchema = z.object({
  priceId: z.string().regex(/^price_[A-Za-z0-9]{1,100}$/),
  inStock: z.number().int().min(0).max(100_000).nullable(),
});
export type StockUpdate = z.infer<typeof stockUpdateSchema>;

/**
 * The Stripe price update for a stock edit. Setting stock above 0 re-activates a price that
 * sold out; setting it to 0 archives it (shown as sold out; a product's default price stays
 * active, which Stripe requires, and is still sold out); untracking clears the metadata
 * and keeps it buyable. The total is raised when the new count exceeds it.
 */
export function stockUpdateParams(
  update: StockUpdate,
  current: { total: number | null; isDefault?: boolean },
): Stripe.PriceUpdateParams {
  if (update.inStock === null) {
    return { metadata: { [REMAINING]: "", [TOTAL]: "" }, active: true };
  }
  const total = Math.max(update.inStock, current.total ?? 0);
  return {
    metadata: { [REMAINING]: String(update.inStock), [TOTAL]: String(total) },
    // Stripe can't archive a product's default price; stock 0 alone already shows it sold out.
    ...(update.inStock === 0 && current.isDefault ? {} : { active: update.inStock > 0 }),
  };
}
