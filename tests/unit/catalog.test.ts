import { describe, expect, it } from "vitest";
import {
  buildCatalog,
  catalogPriceIds,
  groupByStyle,
  normalizeHex,
  productLabel,
} from "@bpf/shared/catalog-core";

type P = Parameters<typeof buildCatalog>[0][number];
type Pr = Parameters<typeof buildCatalog>[1][number];

const product = (id: string, over: Partial<P> = {}): P => ({
  id,
  active: true,
  name: id,
  description: `${id} description`,
  images: [],
  metadata: { shop: "true" },
  ...over,
});

const price = (id: string, productId: string, over: Partial<Pr> = {}): Pr => ({
  id,
  active: true,
  product: productId,
  unit_amount: 1500,
  currency: "usd",
  type: "one_time",
  nickname: null,
  metadata: {},
  ...over,
});

describe("buildCatalog", () => {
  it("maps a single-price product", () => {
    const [shaker] = buildCatalog(
      [product("prod_shaker", { name: "Shaker", images: ["https://img/shaker.jpg"] })],
      [price("price_shaker", "prod_shaker")],
    );
    expect(shaker).toEqual({
      id: "prod_shaker",
      name: "Shaker",
      description: "prod_shaker description",
      image: "https://img/shaker.jpg",
      price: 1500,
      priceId: "price_shaker",
      soldOut: false,
    });
  });

  it("maps sizes in size order with their own prices", () => {
    const [tee] = buildCatalog(
      [product("prod_tee")],
      [
        price("p_xl", "prod_tee", { metadata: { variant: "XL" }, unit_amount: 2800 }),
        price("p_s", "prod_tee", { nickname: "S", unit_amount: 2500 }),
        price("p_m", "prod_tee", { metadata: { variant: "M" }, unit_amount: 2500 }),
      ],
    );
    expect(tee!.price).toBe(2500);
    expect(tee!.priceId).toBeUndefined();
    expect(tee!.variants!.map((v) => [v.label, v.price])).toEqual([
      ["S", 2500],
      ["M", 2500],
      ["XL", 2800],
    ]);
  });

  it("shows only active products flagged for the shop", () => {
    const catalog = buildCatalog(
      [
        product("prod_shop"),
        product("prod_unflagged", { metadata: {} }),
        product("prod_archived", { active: false }),
      ],
      [price("a", "prod_shop"), price("b", "prod_unflagged"), price("c", "prod_archived")],
    );
    expect(catalog.map((p) => p.id)).toEqual(["prod_shop"]);
  });

  it("keeps sold-out (stock 0) archived prices but hides other archived ones", () => {
    const [tee] = buildCatalog(
      [product("prod_tee")],
      [
        price("p_s", "prod_tee", { nickname: "S" }),
        price("p_m", "prod_tee", {
          nickname: "M",
          active: false,
          metadata: { st_remaining_stock_quantity: "0" },
        }),
        price("p_old", "prod_tee", { nickname: "L", active: false }),
      ],
    );
    expect(tee!.variants).toEqual([
      { label: "S", priceId: "p_s", price: 1500, soldOut: false },
      { label: "M", priceId: "p_m", price: 1500, soldOut: true },
    ]);
    expect(tee!.soldOut).toBe(false);
  });

  it("marks a product sold out when every option is", () => {
    const [p] = buildCatalog(
      [product("prod_x")],
      [price("p", "prod_x", { metadata: { st_remaining_stock_quantity: "0" } })],
    );
    expect(p!.soldOut).toBe(true);
  });

  it("skips recurring, non-USD and custom-amount prices, and products left with none", () => {
    const catalog = buildCatalog(
      [product("prod_a"), product("prod_b")],
      [
        price("sub", "prod_a", { type: "recurring" }),
        price("eur", "prod_a", { currency: "eur" }),
        price("custom", "prod_a", { unit_amount: null }),
        price("ok", "prod_b"),
      ],
    );
    expect(catalog.map((p) => p.id)).toEqual(["prod_b"]);
  });

  it("orders products by metadata sort, then name", () => {
    const catalog = buildCatalog(
      [
        product("prod_b", { name: "Bands" }),
        product("prod_t", { name: "Tee", metadata: { shop: "true", sort: "1" } }),
        product("prod_a", { name: "Anchor" }),
      ],
      [price("1", "prod_b"), price("2", "prod_t"), price("3", "prod_a")],
    );
    expect(catalog.map((p) => p.name)).toEqual(["Tee", "Anchor", "Bands"]);
  });

  it("lists every purchasable price for the checkout allowlist", () => {
    const catalog = buildCatalog(
      [product("prod_tee"), product("prod_shaker")],
      [
        price("p_s", "prod_tee", { nickname: "S" }),
        price("p_m", "prod_tee", { nickname: "M" }),
        price("p_shaker", "prod_shaker"),
      ],
    );
    expect([...catalogPriceIds(catalog)].sort()).toEqual(["p_m", "p_s", "p_shaker"]);
  });
});

describe("styles and colors", () => {
  const tee = (id: string, color: string, hex?: string) =>
    product(id, {
      name: "BPF Training Tee",
      metadata: {
        shop: "true",
        style: "bpf-training-tee",
        color,
        ...(hex ? { color_hex: hex } : {}),
      },
    });

  it("reads style, color and a normalized swatch hex", () => {
    const [white] = buildCatalog([tee("prod_w", " White ", "FFF")], [price("p_w", "prod_w")]);
    expect(white).toMatchObject({ style: "bpf-training-tee", color: "White", colorHex: "#fff" });
    expect(normalizeHex("#1A2b3C")).toBe("#1a2b3c");
    expect(normalizeHex("red")).toBeUndefined();
    expect(normalizeHex("#12345")).toBeUndefined();
  });

  it("groups colors of a style into one shop item, in catalog order", () => {
    const catalog = buildCatalog(
      [tee("prod_w", "White"), product("prod_shaker", { name: "Shaker" }), tee("prod_b", "Black")],
      [price("p_w", "prod_w"), price("p_s", "prod_shaker"), price("p_b", "prod_b")],
    );
    const styles = groupByStyle(catalog);
    expect(styles.map((s) => [s.key, s.name, s.products.map((p) => p.color ?? "-")])).toEqual([
      ["bpf-training-tee", "BPF Training Tee", ["White", "Black"]],
      ["prod_shaker", "Shaker", ["-"]],
    ]);
  });

  it("labels colored products with their color", () => {
    expect(productLabel({ name: "BPF Training Tee", color: "White" })).toBe(
      "BPF Training Tee – White",
    );
    expect(productLabel({ name: "Shaker" })).toBe("Shaker");
  });
});
