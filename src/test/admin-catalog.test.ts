import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  catalogActionSchema,
  lookupKeyFor,
  replacementPriceParams,
  sizesProblem,
} from "@/lib/admin-catalog-core";
import { applyCatalogAction, handleCatalog, type CatalogStripe } from "@/lib/admin-catalog.server";

// ---------------------------------------------------------------- in-memory Stripe
type P = {
  id: string;
  active: boolean;
  name: string;
  description: string | null;
  images: string[];
  metadata: Record<string, string>;
  default_price: string | null;
  tax_code?: string;
};
type Pr = {
  id: string;
  active: boolean;
  product: string;
  unit_amount: number;
  currency: string;
  nickname: string | null;
  lookup_key: string | null;
  tax_behavior: string;
  metadata: Record<string, string>;
};
let products: Map<string, P>;
let prices: Map<string, Pr>;
let n = 0;
const page = <T>(items: T[]) => ({ autoPagingToArray: async () => items });
const missing = () =>
  Object.assign(new Error("No such object"), { code: "resource_missing", statusCode: 404 });

const stripe = {
  products: {
    create: vi.fn(async (p: Record<string, unknown>) => {
      const prod: P = {
        id: `prod_new${++n}`,
        active: true,
        name: p["name"] as string,
        description: (p["description"] as string) ?? null,
        images: (p["images"] as string[]) ?? [],
        metadata: (p["metadata"] as Record<string, string>) ?? {},
        default_price: null,
        tax_code: p["tax_code"] as string,
      };
      products.set(prod.id, prod);
      return prod;
    }),
    update: vi.fn(async (id: string, p: Record<string, unknown>) => {
      const prod = products.get(id)!;
      Object.assign(prod, {
        ...p,
        metadata: { ...prod.metadata, ...((p["metadata"] as Record<string, string>) ?? {}) },
      });
      return prod;
    }),
    retrieve: vi.fn(async (id: string) => {
      const prod = products.get(id);
      if (!prod) throw missing();
      return prod;
    }),
    list: vi.fn(() => page([...products.values()].filter((p) => p.active))),
  },
  prices: {
    create: vi.fn(async (p: Record<string, unknown>) => {
      if (p["lookup_key"]) {
        const holder = [...prices.values()].find((x) => x.lookup_key === p["lookup_key"]);
        if (holder && !p["transfer_lookup_key"]) throw new Error("lookup_key already in use");
        if (holder) holder.lookup_key = null;
      }
      const price: Pr = {
        id: `price_new${++n}`,
        active: true,
        product: p["product"] as string,
        unit_amount: p["unit_amount"] as number,
        currency: "usd",
        nickname: (p["nickname"] as string) ?? null,
        lookup_key: (p["lookup_key"] as string) ?? null,
        tax_behavior: p["tax_behavior"] as string,
        metadata: (p["metadata"] as Record<string, string>) ?? {},
      };
      prices.set(price.id, price);
      return price;
    }),
    update: vi.fn(async (id: string, p: Record<string, unknown>) => {
      const price = prices.get(id)!;
      const product = products.get(price.product)!;
      if (p["active"] === false && product.default_price === id) {
        throw new Error("This price cannot be archived because it is the default price");
      }
      Object.assign(price, {
        ...p,
        metadata: Object.fromEntries(
          Object.entries({
            ...price.metadata,
            ...((p["metadata"] as Record<string, string>) ?? {}),
          }).filter(([, v]) => v !== ""),
        ),
      });
      return price;
    }),
    retrieve: vi.fn(async (id: string) => {
      const price = prices.get(id);
      if (!price) throw missing();
      return price;
    }),
    list: vi.fn((q: { product: string; active?: boolean }) =>
      page(
        [...prices.values()].filter(
          (p) => p.product === q.product && (q.active === undefined || p.active === q.active),
        ),
      ),
    ),
  },
} as unknown as CatalogStripe;

const tee = (id: string, color: string, extra: Partial<P> = {}): P => ({
  id,
  active: true,
  name: "BPF Training Tee",
  description: "Soft tee",
  images: [],
  metadata: { shop: "true", style: "bpf-training-tee", color },
  default_price: null,
  ...extra,
});
const size = (
  id: string,
  product: string,
  label: string | null,
  amount = 2500,
  extra: Partial<Pr> = {},
): Pr => ({
  id,
  active: true,
  product,
  unit_amount: amount,
  currency: "usd",
  nickname: label,
  lookup_key: lookupKeyFor(product, label),
  tax_behavior: "exclusive",
  metadata: label ? { variant: label } : {},
  ...extra,
});

beforeEach(() => {
  n = 0;
  products = new Map([
    ["prod_w", tee("prod_w", "White")],
    ["prod_b", tee("prod_b", "Black", { default_price: "price_bS" })],
    ["prod_other", { ...tee("prod_other", ""), metadata: {} }],
  ]);
  prices = new Map([
    ["price_wS", size("price_wS", "prod_w", "S")],
    [
      "price_wM",
      size("price_wM", "prod_w", "M", 2500, {
        metadata: { variant: "M", st_remaining_stock_quantity: "4", st_total_stock_quantity: "10" },
      }),
    ],
    ["price_bS", size("price_bS", "prod_b", "S")],
    ["price_bM", size("price_bM", "prod_b", "M")],
  ]);
  vi.clearAllMocks();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const run = (action: unknown) => applyCatalogAction(stripe, catalogActionSchema.parse(action));

// ---------------------------------------------------------------- core
describe("catalog action rules", () => {
  it("validates sizes", () => {
    expect(sizesProblem([{ label: null }])).toBeNull();
    expect(sizesProblem([{ label: "S" }, { label: "M" }])).toBeNull();
    expect(sizesProblem([{ label: null }, { label: "M" }])).toMatch(/label for each/);
    expect(sizesProblem([{ label: "s" }, { label: "S" }])).toMatch(/only be listed once/);
  });

  it("rejects bad input", () => {
    const base = {
      action: "createProduct",
      name: "Hoodie",
      description: "",
      imageUrl: null,
      taxCategory: "clothing",
      visible: true,
    };
    expect(
      catalogActionSchema.safeParse({ ...base, sizes: [{ label: "S", price: 49, inStock: null }] })
        .success,
    ).toBe(false);
    expect(
      catalogActionSchema.safeParse({
        ...base,
        name: " ",
        sizes: [{ label: "S", price: 4500, inStock: null }],
      }).success,
    ).toBe(false);
    expect(
      catalogActionSchema.safeParse({
        ...base,
        imageUrl: "http://x.test/a.jpg",
        sizes: [{ label: "S", price: 4500, inStock: null }],
      }).success,
    ).toBe(false);
    expect(catalogActionSchema.safeParse({ ...base, sizes: [] }).success).toBe(false);
    expect(
      catalogActionSchema.safeParse({ action: "changePrice", priceId: "nope", price: 100 }).success,
    ).toBe(false);
  });

  it("builds lookup keys and replacement prices that keep size, stock and key", () => {
    expect(lookupKeyFor("prod_AbC", "2XL")).toBe("prod_abc-2xl");
    expect(lookupKeyFor("prod_AbC", null)).toBe("prod_abc-one");
    const old = size("price_x", "prod_w", "M", 2500, {
      metadata: { variant: "M", st_remaining_stock_quantity: "4" },
    });
    expect(replacementPriceParams(old as never, 2800)).toMatchObject({
      product: "prod_w",
      unit_amount: 2800,
      nickname: "M",
      metadata: { variant: "M", st_remaining_stock_quantity: "4" },
      lookup_key: "prod_w-m",
      transfer_lookup_key: true,
    });
  });
});

// ---------------------------------------------------------------- actions
describe("applyCatalogAction", () => {
  it("creates a product with sizes, stock and tax code", async () => {
    const { key } = (await run({
      action: "createProduct",
      name: "BPF Hoodie",
      description: "Warm",
      imageUrl: "https://img.test/hoodie.jpg",
      taxCategory: "clothing",
      visible: false,
      sizes: [
        { label: "M", price: 4500, inStock: 5 },
        { label: "L", price: 4500, inStock: null },
      ],
    })) as { key: string };
    const prod = products.get(key)!;
    expect(prod).toMatchObject({
      name: "BPF Hoodie",
      images: ["https://img.test/hoodie.jpg"],
      tax_code: "txcd_30011000",
      metadata: { shop: "false" },
    });
    const made = [...prices.values()].filter((p) => p.product === key);
    expect(
      made.map((p) => [
        p.nickname,
        p.unit_amount,
        p.metadata["st_remaining_stock_quantity"] ?? "∞",
        p.lookup_key,
      ]),
    ).toEqual([
      ["M", 4500, "5", `${key}-m`],
      ["L", 4500, "∞", `${key}-l`],
    ]);
  });

  it("updates name, description and visibility on every color of an item", async () => {
    await run({
      action: "updateItem",
      key: "bpf-training-tee",
      name: "BPF Tee",
      description: "New",
      visible: false,
    });
    expect(
      [products.get("prod_w")!, products.get("prod_b")!].map((p) => [
        p.name,
        p.description,
        p.metadata["shop"],
        p.metadata["color"],
      ]),
    ).toEqual([
      ["BPF Tee", "New", "false", "White"],
      ["BPF Tee", "New", "false", "Black"],
    ]);
    expect(products.get("prod_other")!.name).toBe("BPF Training Tee");
  });

  it("adds a size, refusing duplicates", async () => {
    await run({ action: "addSize", productId: "prod_w", label: "XL", price: 2700, inStock: 3 });
    expect(
      [...prices.values()].find((p) => p.nickname === "XL" && p.product === "prod_w"),
    ).toMatchObject({
      unit_amount: 2700,
      metadata: { variant: "XL", st_remaining_stock_quantity: "3" },
    });
    await expect(
      run({ action: "addSize", productId: "prod_w", label: "s", price: 2500, inStock: null }),
    ).rejects.toThrow(/already exists/);
  });

  it("changes a price: new price keeps stock and key, old one archived", async () => {
    await run({ action: "changePrice", priceId: "price_wM", price: 2800 });
    const old = prices.get("price_wM")!;
    const replacement = [...prices.values()].find(
      (p) => p.product === "prod_w" && p.unit_amount === 2800,
    )!;
    expect(old.active).toBe(false);
    expect(old.lookup_key).toBeNull();
    expect(replacement).toMatchObject({
      active: true,
      nickname: "M",
      lookup_key: "prod_w-m",
      metadata: { st_remaining_stock_quantity: "4" },
    });
  });

  it("moves the default price before archiving it", async () => {
    await run({ action: "changePrice", priceId: "price_bS", price: 2600 });
    const replacement = [...prices.values()].find(
      (p) => p.product === "prod_b" && p.unit_amount === 2600,
    )!;
    expect(products.get("prod_b")!.default_price).toBe(replacement.id);
    expect(prices.get("price_bS")!.active).toBe(false);

    await run({ action: "retireSize", priceId: replacement.id });
    expect(products.get("prod_b")!.default_price).toBe("price_bM");
    expect(prices.get(replacement.id)!.active).toBe(false);
  });

  it("retires a size and clears its stock, but never the last one", async () => {
    await run({ action: "retireSize", priceId: "price_wM" });
    expect(prices.get("price_wM")).toMatchObject({ active: false, metadata: { variant: "M" } });
    await expect(run({ action: "retireSize", priceId: "price_wS" })).rejects.toThrow(
      /at least one size/,
    );
  });

  it("refuses products the admin doesn't manage", async () => {
    await expect(
      run({ action: "updatePhoto", productId: "prod_other", imageUrl: null }),
    ).rejects.toThrow(/isn't managed/);
    await expect(
      run({ action: "updatePhoto", productId: "prod_gone", imageUrl: null }),
    ).rejects.toThrow(/no longer exists/);
  });
});

describe("handleCatalog", () => {
  const auth = async () => ({ email: "rudy@example.com" });
  const post = (body: unknown) =>
    new Request("https://shop.example.dev/api/admin/catalog", {
      method: "POST",
      body: JSON.stringify(body),
    });

  it("requires admin auth", async () => {
    const res = await handleCatalog(post({}), {
      stripe,
      auth: async () => new Response("no", { status: 401 }),
    });
    expect(res.status).toBe(401);
  });

  it("explains validation and rule errors", async () => {
    const bad = await handleCatalog(
      post({ action: "changePrice", priceId: "price_wS", price: 10 }),
      { stripe, auth },
    );
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as { error: string }).error).toMatch(/price.*\$0\.50/);
    const rule = await handleCatalog(
      post({ action: "addSize", productId: "prod_w", label: "S", price: 2500, inStock: null }),
      { stripe, auth },
    );
    expect(rule.status).toBe(400);
  });

  it("returns the new product's key", async () => {
    const res = await handleCatalog(
      post({
        action: "createProduct",
        name: "Shaker",
        description: "",
        imageUrl: null,
        taxCategory: "general",
        visible: true,
        sizes: [{ label: null, price: 1500, inStock: 10 }],
      }),
      { stripe, auth },
    );
    expect(res.status).toBe(200);
    expect(((await res.json()) as { key: string }).key).toMatch(/^prod_new/);
  });
});
