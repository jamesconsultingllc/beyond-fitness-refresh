/**
 * Pure view logic for the admin Inventory table: summary counts, search + filter, and turning
 * edited "In stock" fields into the updates to save. Kept out of the component so it's testable.
 */
import type { InventoryRow, StockStatus, StockUpdate } from "./admin-inventory-core";

export type InventoryFilter = "attention" | "all" | "sold_out" | "untracked";

export type InventorySummary = Record<
  "items" | "low" | "sold_out" | "untracked" | "attention",
  number
>;

export function summarize(rows: InventoryRow[]): InventorySummary {
  const count = (s: StockStatus) => rows.filter((r) => r.status === s).length;
  const low = count("low");
  const soldOut = count("sold_out");
  return {
    items: rows.length,
    low,
    sold_out: soldOut,
    untracked: count("untracked"),
    attention: low + soldOut,
  };
}

/** Sold out first, then low, then the rest; ties keep the API's product/size order. */
const URGENCY: Record<StockStatus, number> = { sold_out: 0, low: 1, available: 2, untracked: 3 };

export function filterRows(
  rows: InventoryRow[],
  { filter, query }: { filter: InventoryFilter; query: string },
): InventoryRow[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (r: InventoryRow) => {
    const text = `${r.productName} ${r.variant ?? ""}`.toLowerCase();
    return words.every((w) => text.includes(w));
  };
  const inFilter = (r: InventoryRow) =>
    filter === "all" ||
    (filter === "attention" && (r.status === "low" || r.status === "sold_out")) ||
    r.status === filter;
  const result = rows.filter((r) => inFilter(r) && matches(r));
  if (filter === "attention") {
    return result
      .map((r, i) => ({ r, i }))
      .sort((a, b) => URGENCY[a.r.status] - URGENCY[b.r.status] || a.i - b.i)
      .map(({ r }) => r);
  }
  return result;
}

/**
 * Reads an "In stock" field: a whole number, or empty for "not tracked" (unlimited).
 * Returns undefined when the text isn't valid.
 */
export function parseStockInput(text: string): number | null | undefined {
  const t = text.trim();
  if (t === "") return null;
  if (!/^\d{1,6}$/.test(t)) return undefined;
  return Number(t);
}

export const formatStock = (n: number | null) => (n === null ? "" : String(n));

export type PendingChanges = {
  updates: StockUpdate[];
  /** priceIds whose field holds text that isn't a valid count. */
  invalid: string[];
};

/** Edited fields that differ from Stripe's current value become updates to save. */
export function pendingChanges(
  rows: InventoryRow[],
  drafts: Record<string, string>,
): PendingChanges {
  const updates: StockUpdate[] = [];
  const invalid: string[] = [];
  for (const row of rows) {
    const draft = drafts[row.priceId];
    if (draft === undefined) continue;
    const parsed = parseStockInput(draft);
    if (parsed === undefined) invalid.push(row.priceId);
    else if (parsed !== row.inStock) updates.push({ priceId: row.priceId, inStock: parsed });
  }
  return { updates, invalid };
}

/** The first filter worth showing: needs attention if anything does, otherwise everything. */
export const defaultFilter = (rows: InventoryRow[]): InventoryFilter =>
  summarize(rows).attention > 0 ? "attention" : "all";
