/**
 * Pure inventory logic: our own replacement for Stockly's "deduct stock after a sale".
 * Stock lives on each Stripe Price's metadata using Stockly's keys, so the Stockly app (if
 * installed) and the Dashboard keep showing the same numbers. No Stripe client here.
 */
import type Stripe from "stripe";
import { STOCK_REMAINING_KEY, itemLabel, remainingStock, type indexCatalog } from "./checkout-core";
import { inventoryConfig } from "./site";

export const STOCK_TOTAL_KEY = "st_total_stock_quantity";
/** PaymentIntent metadata flag: this order's stock has been deducted (makes retries safe). */
export const STOCK_DEDUCTED_KEY = "stock_deducted";

export type OrderLine = { priceId: string; quantity: number };
export type StockPrice = Pick<Stripe.Price, "id" | "active" | "metadata"> & {
  /** The product's default price: Stripe refuses to archive it, so it stays active at 0. */
  isDefault?: boolean;
};

export type StockChange = {
  priceId: string;
  label: string;
  before: number;
  after: number;
  /** Archive the Price (Stripe shows it as unavailable; checkout reports it sold out). */
  archive: boolean;
  /** Alert to send for this change, if it crossed a threshold. */
  alert: "sold_out" | "low" | null;
};

/** Sums quantities per Price (an order can list the same Price on more than one line). */
export function mergeLines(lines: OrderLine[]): OrderLine[] {
  const totals = new Map<string, number>();
  for (const { priceId, quantity } of lines) {
    if (quantity > 0) totals.set(priceId, (totals.get(priceId) ?? 0) + quantity);
  }
  return [...totals].map(([priceId, quantity]) => ({ priceId, quantity }));
}

/**
 * Works out the new stock for every stock-tracked Price in an order. Prices without stock
 * metadata are skipped. Stock never goes below 0 (an oversell is clamped and reported as
 * sold out).
 */
export function planStockChanges(
  lines: OrderLine[],
  prices: Map<string, StockPrice>,
  {
    lowStockThreshold = inventoryConfig.lowStockThreshold,
    autoArchive = true,
    /** Catalog index for readable labels ("BPF Training Tee (M)"); falls back to the Price ID. */
    index = new Map() as ReturnType<typeof indexCatalog>,
  } = {},
): StockChange[] {
  const changes: StockChange[] = [];
  for (const { priceId, quantity } of mergeLines(lines)) {
    const price = prices.get(priceId);
    const before = remainingStock(price ?? null);
    if (!price || before === null) continue;
    const after = Math.max(0, before - quantity);
    const alert =
      after === 0
        ? "sold_out"
        : before > lowStockThreshold && after <= lowStockThreshold
          ? "low"
          : null;
    changes.push({
      priceId,
      label: index.has(priceId) ? itemLabel(priceId, index) : priceId,
      before,
      after,
      archive: autoArchive && after === 0 && price.active && !price.isDefault,
      alert,
    });
  }
  return changes;
}

/** Params for `stripe.prices.update` that apply one change. */
export function priceUpdateParams(change: StockChange): Stripe.PriceUpdateParams {
  return {
    metadata: { [STOCK_REMAINING_KEY]: String(change.after) },
    ...(change.archive ? { active: false } : {}),
  };
}

/** Plain-text alert for the store owner, or null when nothing crossed a threshold. */
export function stockAlertEmail(
  changes: StockChange[],
  { lowStockThreshold = inventoryConfig.lowStockThreshold } = {},
): { subject: string; text: string } | null {
  const soldOut = changes.filter((c) => c.alert === "sold_out");
  const low = changes.filter((c) => c.alert === "low");
  if (!soldOut.length && !low.length) return null;

  const names = (list: StockChange[]) => list.map((c) => c.label).join(", ");
  const subject = soldOut.length ? `Sold out: ${names(soldOut)}` : `Low stock: ${names(low)}`;

  const lines = [
    ...soldOut.map(
      (c) => `SOLD OUT  ${c.label}: 0 left${c.archive ? " (hidden from checkout)" : ""}`,
    ),
    ...low.map((c) => `LOW       ${c.label}: ${c.after} left (alert at ${lowStockThreshold})`),
  ];
  const text = [
    "Stock update from the Beyond Physical Fitness shop:",
    "",
    ...lines,
    "",
    "To restock, run scripts/stock.sh set <item> <quantity> (see docs/stripe-setup.md).",
    "It updates the count and makes a sold-out price available again.",
  ].join("\n");
  return { subject, text };
}
