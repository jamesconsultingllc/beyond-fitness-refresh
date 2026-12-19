import { describe, expect, it } from "vitest";
import {
  addLine,
  cartSubtotal,
  removeLine,
  resolveLine,
  sanitizeLines,
  setLineQuantity,
  type CartLine,
} from "../../apps/public/src/lib/cart";
import type { Product } from "@bpf/shared/catalog-core";

const catalog: Product[] = [
  {
    id: "tee",
    name: "Tee",
    description: "",
    price: 2500,
    variants: [
      { label: "M", priceId: "p_m", price: 2500 },
      { label: "L", priceId: "p_l", price: 2500, soldOut: true },
      { label: "XXL", priceId: "p_xxl", price: 2800 },
    ],
  },
  { id: "shaker", name: "Shaker", description: "", price: 1500, priceId: "p_shaker" },
];

const tee = (quantity: number): CartLine => ({
  productId: "tee",
  priceId: "p_m",
  variantLabel: "M",
  quantity,
});

describe("cart", () => {
  it("merges lines with the same price and caps quantity at 10", () => {
    const lines = addLine(addLine([], tee(6)), tee(7));
    expect(lines).toHaveLength(1);
    expect(lines[0]!.quantity).toBe(10);
  });

  it("keeps quantities between 1 and 10 when set directly", () => {
    expect(setLineQuantity([tee(2)], "p_m", 0)[0]!.quantity).toBe(1);
    expect(setLineQuantity([tee(2)], "p_m", 99)[0]!.quantity).toBe(10);
  });

  it("removes a line", () => {
    expect(removeLine([tee(1)], "p_m")).toEqual([]);
  });

  it("prices the subtotal from the catalog", () => {
    const lines = [tee(2), { productId: "shaker", priceId: "p_shaker", quantity: 1 }];
    expect(cartSubtotal(lines, catalog)).toBe(6500);
  });

  it("flags sold-out variants and rejects unknown prices", () => {
    expect(resolveLine({ productId: "tee", priceId: "p_l", quantity: 1 }, catalog)?.soldOut).toBe(
      true,
    );
    expect(resolveLine({ productId: "tee", priceId: "p_shaker", quantity: 1 }, catalog)).toBeNull();
  });

  it("drops malformed or stale stored lines", () => {
    const raw = [tee(3), { productId: "gone", priceId: "x", quantity: 1 }, { nope: true }, "junk"];
    expect(sanitizeLines(raw, catalog)).toEqual([tee(3)]);
    expect(sanitizeLines("not an array", catalog)).toEqual([]);
  });
});

describe("cart with variant prices", () => {
  it("prices each line by its variant", () => {
    const lines: CartLine[] = [
      { productId: "tee", priceId: "p_xxl", variantLabel: "XXL", quantity: 2 },
      tee(1),
    ];
    expect(cartSubtotal(lines, catalog)).toBe(2 * 2800 + 2500);
  });

  it("keeps stored lines until the catalog has loaded", () => {
    expect(sanitizeLines([{ productId: "gone", priceId: "p_x", quantity: 1 }])).toHaveLength(1);
  });
});
