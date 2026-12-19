import { describe, expect, it } from "vitest";
import {
  mergeLines,
  planStockChanges,
  priceUpdateParams,
  stockAlertEmail,
  type StockPrice,
} from "../../apps/public/src/lib/inventory";
import { indexCatalog } from "@bpf/shared/checkout-core";

const SHAKER = "price_shaker";
const TEE_M = "price_tee_m";
const BANDS = "price_bands";
const index = indexCatalog([
  { id: "prod_shaker", name: "BPF Shaker Bottle", description: "", price: 1500, priceId: SHAKER },
  { id: "prod_bands", name: "Resistance Band Set", description: "", price: 3000, priceId: BANDS },
  {
    id: "prod_tee",
    name: "BPF Training Tee",
    description: "",
    price: 2500,
    variants: [{ label: "M", priceId: TEE_M, price: 2500 }],
  },
]);

const price = (id: string, remaining?: number, active = true): StockPrice => ({
  id,
  active,
  metadata: remaining === undefined ? {} : { st_remaining_stock_quantity: String(remaining) },
});
const catalog = (...list: StockPrice[]) => new Map(list.map((p) => [p.id, p]));

describe("mergeLines", () => {
  it("sums repeated prices and drops empty lines", () => {
    expect(
      mergeLines([
        { priceId: "a", quantity: 2 },
        { priceId: "b", quantity: 0 },
        { priceId: "a", quantity: 3 },
      ]),
    ).toEqual([{ priceId: "a", quantity: 5 }]);
  });
});

describe("planStockChanges", () => {
  const opts = { lowStockThreshold: 3, index };

  it("deducts tracked prices and skips untracked ones", () => {
    const changes = planStockChanges(
      [
        { priceId: SHAKER, quantity: 2 },
        { priceId: TEE_M, quantity: 1 },
      ],
      catalog(price(SHAKER, 15), price(TEE_M)),
      opts,
    );
    expect(changes).toEqual([
      {
        priceId: SHAKER,
        label: "BPF Shaker Bottle",
        before: 15,
        after: 13,
        archive: false,
        alert: null,
      },
    ]);
  });

  it("alerts once when crossing the low-stock threshold", () => {
    const plan = (before: number, qty: number) =>
      planStockChanges(
        [{ priceId: SHAKER, quantity: qty }],
        catalog(price(SHAKER, before)),
        opts,
      )[0]!.alert;
    expect(plan(5, 2)).toBe("low"); // 5 → 3
    expect(plan(4, 3)).toBe("low"); // 4 → 1
    expect(plan(3, 1)).toBeNull(); // already low: no repeat alert
    expect(plan(10, 2)).toBeNull();
  });

  it("archives and alerts at zero, clamping an oversell", () => {
    const [change] = planStockChanges(
      [{ priceId: BANDS, quantity: 6 }],
      catalog(price(BANDS, 4)),
      opts,
    );
    expect(change).toMatchObject({ before: 4, after: 0, archive: true, alert: "sold_out" });
    expect(priceUpdateParams(change!)).toEqual({
      metadata: { st_remaining_stock_quantity: "0" },
      active: false,
    });
  });

  it("never archives a product's default price (Stripe refuses), but still reports sold out", () => {
    const [change] = planStockChanges(
      [{ priceId: BANDS, quantity: 1 }],
      catalog({ ...price(BANDS, 1), isDefault: true }),
      opts,
    );
    expect(change).toMatchObject({ after: 0, archive: false, alert: "sold_out" });
    expect(priceUpdateParams(change!)).not.toHaveProperty("active");
  });

  it("doesn't archive an already-archived price or when auto-archive is off", () => {
    expect(
      planStockChanges([{ priceId: BANDS, quantity: 1 }], catalog(price(BANDS, 1, false)), opts)[0]!
        .archive,
    ).toBe(false);
    expect(
      planStockChanges([{ priceId: BANDS, quantity: 1 }], catalog(price(BANDS, 1)), {
        ...opts,
        autoArchive: false,
      })[0]!.archive,
    ).toBe(false);
  });

  it("labels unknown prices by ID", () => {
    expect(
      planStockChanges([{ priceId: "price_x", quantity: 1 }], catalog(price("price_x", 9)), {
        lowStockThreshold: 3,
      })[0]!.label,
    ).toBe("price_x");
  });

  it("ignores prices it couldn't load", () => {
    expect(planStockChanges([{ priceId: "price_gone", quantity: 1 }], catalog(), opts)).toEqual([]);
  });
});

describe("stockAlertEmail", () => {
  it("returns null when nothing crossed a threshold", () => {
    expect(
      stockAlertEmail([
        { priceId: SHAKER, label: "Shaker", before: 9, after: 8, archive: false, alert: null },
      ]),
    ).toBeNull();
  });

  it("leads with sold-out items and lists low ones", () => {
    const email = stockAlertEmail(
      [
        { priceId: BANDS, label: "Bands", before: 1, after: 0, archive: true, alert: "sold_out" },
        { priceId: SHAKER, label: "Shaker", before: 5, after: 2, archive: false, alert: "low" },
      ],
      { lowStockThreshold: 3 },
    )!;
    expect(email.subject).toBe("Sold out: Bands");
    expect(email.text).toContain("SOLD OUT  Bands: 0 left (hidden from checkout)");
    expect(email.text).toContain("LOW       Shaker: 2 left (alert at 3)");
    expect(email.text).toContain("scripts/stock.sh set");
  });

  it("uses a low-stock subject when nothing sold out", () => {
    expect(
      stockAlertEmail([
        { priceId: SHAKER, label: "Shaker", before: 5, after: 2, archive: false, alert: "low" },
      ])!.subject,
    ).toBe("Low stock: Shaker");
  });
});
