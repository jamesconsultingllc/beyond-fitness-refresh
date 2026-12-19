import { describe, expect, it } from "vitest";
import type { InventoryRow } from "../../apps/admin/src/lib/admin-inventory-core";
import {
  defaultFilter,
  filterGroups,
  groupInventory,
  groupStatusText,
  filterRows,
  parseStockInput,
  pendingChanges,
  summarize,
} from "../../apps/admin/src/lib/admin-inventory-view";

const row = (
  priceId: string,
  productName: string,
  variant: string | null,
  inStock: number | null,
  status: InventoryRow["status"],
): InventoryRow => ({
  productId: `prod_${productName}`,
  productName,
  priceId,
  variant,
  price: 2500,
  active: status !== "sold_out",
  inStock,
  status,
  style: null,
  color: null,
  colorHex: null,
  image: null,
  visible: true,
  description: "",
});

const rows = [
  row("p_bands", "Resistance Band Set", null, 2, "low"),
  row("p_shaker", "BPF Shaker Bottle", null, 9, "available"),
  row("p_tee_s", "BPF Training Tee", "S", null, "untracked"),
  row("p_tee_m", "BPF Training Tee", "M", 3, "low"),
  row("p_tee_xl", "BPF Training Tee", "XL", 0, "sold_out"),
];

describe("summarize", () => {
  it("counts items and what needs attention", () => {
    expect(summarize(rows)).toEqual({ items: 5, low: 2, sold_out: 1, untracked: 1, attention: 3 });
  });
});

describe("filterRows", () => {
  const ids = (filter: Parameters<typeof filterRows>[1]["filter"], query = "") =>
    filterRows(rows, { filter, query }).map((r) => r.priceId);

  it("puts sold-out first, then low, under Needs attention", () => {
    expect(ids("attention")).toEqual(["p_tee_xl", "p_bands", "p_tee_m"]);
  });

  it("filters by status and keeps the original order for All", () => {
    expect(ids("all")).toEqual(rows.map((r) => r.priceId));
    expect(ids("sold_out")).toEqual(["p_tee_xl"]);
    expect(ids("untracked")).toEqual(["p_tee_s"]);
  });

  it("searches name and size, every word, any case", () => {
    expect(ids("all", "tee xl")).toEqual(["p_tee_xl"]);
    expect(ids("all", "  SHAKER ")).toEqual(["p_shaker"]);
    expect(ids("attention", "tee")).toEqual(["p_tee_xl", "p_tee_m"]);
    expect(ids("all", "hoodie")).toEqual([]);
  });
});

describe("parseStockInput", () => {
  it("reads whole numbers, empty as not tracked, rejects the rest", () => {
    expect(parseStockInput(" 12 ")).toBe(12);
    expect(parseStockInput("0")).toBe(0);
    expect(parseStockInput("")).toBeNull();
    for (const bad of ["-1", "2.5", "ten", "1e3", "1234567"]) {
      expect(parseStockInput(bad), bad).toBeUndefined();
    }
  });
});

describe("pendingChanges", () => {
  it("returns only real changes and flags invalid fields", () => {
    expect(
      pendingChanges(rows, {
        p_bands: "12", // changed
        p_shaker: "9", // unchanged
        p_tee_s: "", // still untracked: unchanged
        p_tee_m: "", // stop tracking
        p_tee_xl: "lots", // invalid
      }),
    ).toEqual({
      updates: [
        { priceId: "p_bands", inStock: 12 },
        { priceId: "p_tee_m", inStock: null },
      ],
      invalid: ["p_tee_xl"],
    });
  });
});

describe("defaultFilter", () => {
  it("opens on Needs attention only when something needs it", () => {
    expect(defaultFilter(rows)).toBe("attention");
    expect(defaultFilter(rows.filter((r) => r.status === "available"))).toBe("all");
  });
});

describe("item grouping", () => {
  const colored = (
    priceId: string,
    productId: string,
    color: string,
    size: string,
    n: number | null,
    status: InventoryRow["status"],
  ) => ({
    ...row(priceId, "BPF Training Tee", size, n, status),
    productId,
    style: "bpf-training-tee",
    color,
  });
  const all: InventoryRow[] = [
    row("p_bands", "Resistance Band Set", null, 8, "available"),
    colored("w_s", "prod_w", "White", "S", 4, "available"),
    colored("w_m", "prod_w", "White", "M", 0, "sold_out"),
    colored("b_s", "prod_b", "Black", "S", 2, "low"),
    row("p_shaker", "BPF Shaker Bottle", null, null, "untracked"),
  ];
  const groups = groupInventory(all);

  it("puts a style's colors in one item and counts its sizes", () => {
    const tee = groups.find((g) => g.key === "bpf-training-tee")!;
    expect(tee.colors.map((c) => [c.color, c.rows.map((r) => r.variant)])).toEqual([
      ["White", ["S", "M"]],
      ["Black", ["S"]],
    ]);
    expect(tee).toMatchObject({ low: 1, soldOut: 1, untracked: 0 });
    expect(groups.map((g) => g.key)).toEqual([
      "prod_Resistance Band Set",
      "bpf-training-tee",
      "prod_BPF Shaker Bottle",
    ]);
  });

  it("filters and searches items, including by color", () => {
    const keys = (filter: Parameters<typeof filterGroups>[1]["filter"], query = "") =>
      filterGroups(groups, { filter, query }).map((g) => g.key);
    expect(keys("attention")).toEqual(["bpf-training-tee"]);
    expect(keys("untracked")).toEqual(["prod_BPF Shaker Bottle"]);
    expect(keys("all", "black")).toEqual(["bpf-training-tee"]);
    expect(keys("all", "band set")).toEqual(["prod_Resistance Band Set"]);
  });

  it("summarizes an item's status", () => {
    expect(groupStatusText(groups[1]!)).toBe("1 size sold out · 1 low");
    expect(groupStatusText(groups[0]!)).toBe("In stock");
    expect(groupStatusText(groups[2]!)).toBe("Not tracked");
  });
});
