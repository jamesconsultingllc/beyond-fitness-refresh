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

/** One color of an item, with its sizes. */
export type ColorStock = {
  productId: string;
  color: string | null;
  colorHex: string | null;
  image: string | null;
  rows: InventoryRow[];
};

/** One line in the admin list: an item (style) with all its colors and sizes. */
export type InventoryGroup = {
  /** Style slug, or the product ID for a product on its own. Used in the details URL. */
  key: string;
  name: string;
  description: string;
  /** Listed in the shop (false when every color is hidden). */
  visible: boolean;
  image: string | null;
  colors: ColorStock[];
  rows: InventoryRow[];
  low: number;
  soldOut: number;
  untracked: number;
};

/** Groups size rows into items: colors sharing a style are one item. Keeps row order. */
export function groupInventory(rows: InventoryRow[]): InventoryGroup[] {
  const groups = new Map<string, InventoryGroup>();
  for (const row of rows) {
    const key = row.style ?? row.productId;
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        name: row.productName,
        description: row.description,
        visible: row.visible,
        image: row.image,
        colors: [],
        rows: [],
        low: 0,
        soldOut: 0,
        untracked: 0,
      };
      groups.set(key, group);
    }
    let color = group.colors.find((c) => c.productId === row.productId);
    if (!color) {
      color = {
        productId: row.productId,
        color: row.color,
        colorHex: row.colorHex,
        image: row.image,
        rows: [],
      };
      group.colors.push(color);
    }
    color.rows.push(row);
    group.rows.push(row);
    group.image ??= row.image;
    group.visible ||= row.visible;
    if (row.status === "low") group.low += 1;
    if (row.status === "sold_out") group.soldOut += 1;
    if (row.status === "untracked") group.untracked += 1;
  }
  return [...groups.values()];
}

/** Search (name, color, size) and filter at the item level; attention puts sold-out first. */
export function filterGroups(
  groups: InventoryGroup[],
  { filter, query }: { filter: InventoryFilter; query: string },
): InventoryGroup[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (g: InventoryGroup) => {
    const text = [
      g.name,
      ...g.colors.map((c) => c.color ?? ""),
      ...g.rows.map((r) => r.variant ?? ""),
    ]
      .join(" ")
      .toLowerCase();
    return words.every((w) => text.includes(w));
  };
  const inFilter = (g: InventoryGroup) =>
    filter === "all" ||
    (filter === "attention" && g.low + g.soldOut > 0) ||
    (filter === "sold_out" && g.soldOut > 0) ||
    (filter === "untracked" && g.untracked > 0);
  const result = groups.filter((g) => inFilter(g) && matches(g));
  if (filter === "attention") {
    return result
      .map((g, i) => ({ g, i }))
      .sort((a, b) => b.g.soldOut - a.g.soldOut || b.g.low - a.g.low || a.i - b.i)
      .map(({ g }) => g);
  }
  return result;
}

/** "1 size sold out · 2 low", or "All in stock" / "Not tracked". */
export function groupStatusText(g: InventoryGroup) {
  const parts: string[] = [];
  if (g.soldOut) parts.push(`${g.soldOut} ${g.soldOut === 1 ? "size" : "sizes"} sold out`);
  if (g.low) parts.push(`${g.low} low`);
  if (parts.length) return parts.join(" · ");
  return g.untracked === g.rows.length ? "Not tracked" : "In stock";
}
