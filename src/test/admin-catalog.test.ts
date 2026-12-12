import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  catalogActionSchema,
  lookupKeyFor,
  replacementPriceParams,
  sizesProblem,
  styleSlugFor,
  type ImportMatch,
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
  type?: string;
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
        metadata: Object.fromEntries(
          Object.entries((p["metadata"] as Record<string, string>) ?? {}).filter(
            ([, v]) => v !== "",
          ),
        ),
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
        metadata: Object.fromEntries(
          Object.entries({
            ...prod.metadata,
            ...((p["metadata"] as Record<string, string>) ?? {}),
          }).filter(([, v]) => v !== ""),
        ),
      });
      return prod;
    }),
    retrieve: vi.fn(async (id: string) => {
      const prod = products.get(id);
      if (!prod) throw missing();
      return prod;
    }),
    list: vi.fn((q?: { active?: boolean }) =>
      page([...products.values()].filter((p) => q?.active === undefined || p.active === q.active)),
    ),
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
        type: "one_time",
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
  type: "one_time",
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
  const hoodieInColors = (colors: unknown) =>
    run({
      action: "createProduct",
      name: "BPF Zip Hoodie",
      description: "Warm",
      imageUrl: null,
      taxCategory: "clothing",
      visible: true,
      sizes: [
        { label: "M", price: 4500, inStock: null },
        { label: "L", price: 4800, inStock: null },
      ],
      colors,
    });

  it("creates a product in several colors: one Stripe product each, grouped by style", async () => {
    const { key } = (await hoodieInColors([
      {
        color: "Black",
        colorHex: "#000000",
        imageUrl: "https://img.test/b.jpg",
        sizes: [
          { label: "M", price: 4500, inStock: 3 },
          { label: "L", price: 4800, inStock: 1 },
        ],
      },
      {
        color: "Red",
        colorHex: "#cc0000",
        imageUrl: null,
        // Each color has its own sizes and prices.
        sizes: [
          { label: "M", price: 4500, inStock: 0 },
          { label: "L", price: 4800, inStock: null },
          { label: "XL", price: 5000, inStock: 2 },
        ],
      },
    ])) as { key: string };
    expect(key).toBe("bpf-zip-hoodie");
    const made = [...products.values()].filter((p) => p.metadata["style"] === key);
    expect(made.map((p) => [p.metadata["color"], p.images, p.metadata["shop"]])).toEqual([
      ["Black", ["https://img.test/b.jpg"], "true"],
      ["Red", [], "true"],
    ]);
    const stockOf = (id: string) =>
      [...prices.values()]
        .filter((p) => p.product === id)
        .map((p) => [p.nickname, p.unit_amount, p.metadata["st_remaining_stock_quantity"] ?? "∞"]);
    expect(stockOf(made[0]!.id)).toEqual([
      ["M", 4500, "3"],
      ["L", 4800, "1"],
    ]);
    expect(stockOf(made[1]!.id)).toEqual([
      ["M", 4500, "0"],
      ["L", 4800, "∞"],
      ["XL", 5000, "2"],
    ]);
  });

  it("rejects duplicate color names and bad sizes within a color", async () => {
    const one = [{ label: "M", price: 4500, inStock: 1 }];
    await expect(
      hoodieInColors([
        { color: "Black", colorHex: null, imageUrl: null, sizes: one },
        { color: "black", colorHex: null, imageUrl: null, sizes: one },
      ]),
    ).rejects.toThrow("different name");
    await expect(
      hoodieInColors([
        {
          color: "Black",
          colorHex: null,
          imageUrl: null,
          sizes: [
            { label: "M", price: 4500, inStock: 1 },
            { label: "m", price: 4500, inStock: 1 },
          ],
        },
      ]),
    ).rejects.toThrow("Black:");
  });

  it("reports which colors were created when a later one fails", async () => {
    const create = stripe.products.create as unknown as ReturnType<typeof vi.fn>;
    const real = create.getMockImplementation()!;
    create.mockImplementationOnce(real).mockRejectedValueOnce(new Error("Stripe down"));
    await expect(
      hoodieInColors([
        {
          color: "Black",
          colorHex: null,
          imageUrl: null,
          sizes: [{ label: "M", price: 4500, inStock: 1 }],
        },
        {
          color: "Red",
          colorHex: null,
          imageUrl: null,
          sizes: [{ label: "M", price: 4500, inStock: 1 }],
        },
      ]),
    ).rejects.toThrow("Created Black, but Red failed");
  });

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

describe("colors and archiving", () => {
  const hoodie = () => {
    products.set("prod_h", {
      id: "prod_h",
      active: true,
      name: "BPF Hoodie",
      description: "Warm",
      images: [],
      metadata: { shop: "true", sort: "4" },
      default_price: null,
      tax_code: "txcd_30011000",
    });
    prices.set(
      "price_hM",
      size("price_hM", "prod_h", "M", 4500, {
        metadata: { variant: "M", st_remaining_stock_quantity: "3" },
      }),
    );
    prices.set("price_hL", size("price_hL", "prod_h", "L", 4800));
  };
  const productsOf = (style: string) =>
    [...products.values()].filter((p) => p.active && p.metadata["style"] === style);
  const sizesOf = (id: string) => [...prices.values()].filter((p) => p.product === id && p.active);

  it("adds a color to an item: copies name, sizes and prices; stock starts at 0", async () => {
    const res = await run({
      action: "addColor",
      sourceProductId: "prod_w",
      color: "Gray",
      colorHex: "#808080",
      sourceColor: null,
      sourceColorHex: null,
    });
    expect(res).toEqual({ key: "bpf-training-tee" });
    const gray = productsOf("bpf-training-tee").find((p) => p.metadata["color"] === "Gray")!;
    expect(gray).toMatchObject({
      name: "BPF Training Tee",
      description: "Soft tee",
      metadata: { shop: "true", color_hex: "#808080" },
    });
    expect(
      sizesOf(gray.id).map((p) => [
        p.nickname,
        p.unit_amount,
        p.metadata["st_remaining_stock_quantity"],
      ]),
    ).toEqual([
      ["S", 2500, "0"],
      ["M", 2500, "0"],
    ]);
  });

  it("sets the new color's photo when one is given", async () => {
    await run({
      action: "addColor",
      sourceProductId: "prod_w",
      color: "Navy",
      colorHex: "#1f2a44",
      sourceColor: null,
      sourceColorHex: null,
      imageUrl: "https://files.stripe.com/links/navy",
    });
    const navy = productsOf("bpf-training-tee").find((p) => p.metadata["color"] === "Navy")!;
    expect(navy.images).toEqual(["https://files.stripe.com/links/navy"]);
  });

  it("turns a one-color product into an item when its first extra color is added", async () => {
    hoodie();
    await expect(
      run({
        action: "addColor",
        sourceProductId: "prod_h",
        color: "Black",
        colorHex: null,
        sourceColor: null,
        sourceColorHex: null,
      }),
    ).rejects.toThrow(/Name the current color/);
    const res = await run({
      action: "addColor",
      sourceProductId: "prod_h",
      color: "Black",
      colorHex: "#111111",
      sourceColor: "Gray",
      sourceColorHex: "#888888",
    });
    expect(res).toEqual({ key: "bpf-hoodie" });
    expect(products.get("prod_h")!.metadata).toMatchObject({
      style: "bpf-hoodie",
      color: "Gray",
      color_hex: "#888888",
    });
    const black = productsOf("bpf-hoodie").find((p) => p.metadata["color"] === "Black")!;
    expect(black).toMatchObject({ tax_code: "txcd_30011000", metadata: { sort: "4" } });
    expect(sizesOf(black.id).map((p) => [p.nickname, p.unit_amount])).toEqual([
      ["M", 4500],
      ["L", 4800],
    ]);
  });

  it("refuses duplicate colors when adding or renaming", async () => {
    await expect(
      run({
        action: "addColor",
        sourceProductId: "prod_w",
        color: "black",
        colorHex: null,
        sourceColor: null,
        sourceColorHex: null,
      }),
    ).rejects.toThrow(/already has black/);
    await expect(
      run({ action: "updateColor", productId: "prod_w", color: "BLACK", colorHex: null }),
    ).rejects.toThrow(/already has/);
    await run({ action: "updateColor", productId: "prod_w", color: "Cream", colorHex: "#F4F1EA" });
    expect(products.get("prod_w")!.metadata).toMatchObject({
      color: "Cream",
      color_hex: "#f4f1ea",
    });
  });

  it("moves a color into another item (taking its name) or splits it off", async () => {
    hoodie();
    products.get("prod_h")!.metadata["color"] = "Gray";
    expect(
      await run({ action: "moveColor", productId: "prod_h", toStyle: "bpf-training-tee" }),
    ).toEqual({ key: "bpf-training-tee" });
    expect(products.get("prod_h")).toMatchObject({
      name: "BPF Training Tee",
      description: "Soft tee",
      metadata: { style: "bpf-training-tee" },
    });
    expect(await run({ action: "moveColor", productId: "prod_h", toStyle: null })).toEqual({
      key: "prod_h",
    });
    expect(products.get("prod_h")!.metadata["style"]).toBeUndefined();
    await expect(
      run({ action: "moveColor", productId: "prod_w", toStyle: "no-such-item" }),
    ).rejects.toThrow(/no longer exists/);
  });

  it("archives one color or the whole item", async () => {
    await run({ action: "archiveProduct", productId: "prod_b" });
    expect(products.get("prod_b")!.active).toBe(false);
    expect(products.get("prod_w")!.active).toBe(true);
    await run({ action: "archiveItem", key: "bpf-training-tee" });
    expect(products.get("prod_w")!.active).toBe(false);
  });
});

describe("imports", () => {
  const sizes = [{ label: "S", price: 4500, inStock: 10 }];
  const imported = (importKey: string, colors?: unknown) =>
    run({
      action: "createProduct",
      name: "BPF Logo Hoods (Zip-Up)",
      description: "",
      imageUrl: null,
      taxCategory: "clothing",
      visible: false,
      sizes,
      importKey,
      ...(colors ? { colors } : {}),
    });

  it("tags imported products, returns their IDs and refuses the same import twice", async () => {
    const res = await imported("shopify:bpf-logo-hoods:zip-up", [
      { color: "Black", colorHex: "#000000", imageUrl: null, sizes },
    ]);
    expect(res).toEqual({
      key: "bpf-logo-hoods-zip-up",
      productIds: [expect.stringMatching(/^prod_new/)],
    });
    const [id] = (res as { productIds: string[] }).productIds;
    expect(products.get(id!)!.metadata).toMatchObject({
      shop: "false",
      import_key: "shopify:bpf-logo-hoods:zip-up",
      color: "Black",
    });
    await expect(imported("shopify:bpf-logo-hoods:zip-up")).rejects.toMatchObject({ status: 409 });
    expect(await imported("shopify:bpf-logo-hoods:hoodie")).toMatchObject({
      productIds: [expect.any(String)],
    });
  });

  it("adds a color with its own sizes, prices and stock, keeping the import tag", async () => {
    products.get("prod_w")!.metadata["import_key"] = "shopify:tee";
    const gold = {
      action: "addColor",
      sourceProductId: "prod_w",
      color: "Gold",
      colorHex: "#d4a017",
      sourceColor: null,
      sourceColorHex: null,
      imageUrl: null,
      sizes: [
        { label: "M", price: 2700, inStock: 8 },
        { label: "XXL", price: 2900, inStock: null },
      ],
    };
    await run(gold);
    const created = [...products.values()].find((p) => p.metadata["color"] === "Gold")!;
    expect(created.metadata["import_key"]).toBe("shopify:tee");
    expect(
      [...prices.values()]
        .filter((p) => p.product === created.id)
        .map((p) => [p.nickname, p.unit_amount, p.metadata["st_remaining_stock_quantity"]]),
    ).toEqual([
      ["M", 2700, "8"],
      ["XXL", 2900, undefined],
    ]);
    await expect(
      run({
        ...gold,
        color: "Teal",
        sizes: [
          { label: "M", price: 2700, inStock: 1 },
          { label: "m", price: 2700, inStock: 1 },
        ],
      }),
    ).rejects.toThrow(/only be listed once/);
  });

  it("never gives an item the key of an admin page", () => {
    expect(styleSlugFor("Import", [])).toBe("import-2");
    expect(styleSlugFor("New", [])).toBe("new-2");
  });

  it("finds an earlier import's colors by their imported names, archived ones included", async () => {
    expect(await run({ action: "findImport", importKey: "shopify:hoods:zip-up" })).toEqual({
      found: null,
    });
    const res = await imported("shopify:hoods:zip-up", [
      { color: "Black", colorHex: null, imageUrl: null, sizes },
      { color: "Pink", colorHex: null, imageUrl: null, sizes },
    ]);
    const [black, pink] = (res as { productIds: string[] }).productIds;
    await run({ action: "updateColor", productId: black, color: "Jet Black", colorHex: null });
    await run({ action: "archiveProduct", productId: pink });
    await run({
      action: "addColor",
      sourceProductId: black,
      color: "Red",
      colorHex: null,
      sourceColor: null,
      sourceColorHex: null,
      sizes,
    });
    const found = await run({ action: "findImport", importKey: "shopify:hoods:zip-up" });
    expect(found).toEqual({
      found: {
        key: "bpf-logo-hoods-zip-up",
        colors: expect.arrayContaining([
          { productId: black, color: "Black", active: true },
          { productId: pink, color: "Pink", active: false },
          { productId: expect.stringMatching(/^prod_new/), color: "Red", active: true },
        ]),
      },
    });
    expect((found as { found: ImportMatch }).found.colors).toHaveLength(3);
  });

  it("archives a product whose prices fail, so it doesn't count as imported", async () => {
    const create = stripe.prices.create as unknown as ReturnType<typeof vi.fn>;
    const real = create.getMockImplementation()!;
    create.mockImplementationOnce(real).mockRejectedValueOnce(new Error("Stripe down"));
    await expect(
      run({
        action: "createProduct",
        name: "Shaker",
        description: "",
        imageUrl: null,
        taxCategory: "general",
        visible: false,
        sizes: [
          { label: "S", price: 1500, inStock: null },
          { label: "L", price: 1500, inStock: null },
        ],
        importKey: "shopify:shaker",
      }),
    ).rejects.toThrow("Stripe down");
    const shaker = [...products.values()].find((p) => p.name === "Shaker")!;
    expect(shaker.active).toBe(false);
    expect(await run({ action: "findImport", importKey: "shopify:shaker" })).toEqual({
      found: null,
    });
  });
});
