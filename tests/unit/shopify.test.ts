import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildShopifyCatalog,
  shopifyCartSchema,
  shopifyCartInput,
  shopifyCheckoutUrl,
  shopifyProductSchema,
  type ShopifyProduct,
  resolveShopifyStoreConfig,
  shopifySearchSchema,
  SHOP_SEARCH_MAX_LENGTH,
} from "@bpf/shared/shopify-core";
import {
  createShopifyCheckout,
  loadShopifyCatalog,
  requestStorefront,
  getShopifyCatalog,
  type StorefrontRequest,
} from "@bpf/shared/shopify.server";
import { colorSwatches, shopifyConfig } from "@bpf/shared/site";
import type { Product } from "@bpf/shared/catalog-core";

const variant = (id: number, color: string, size: string, availableForSale = true) => ({
  id: `gid://shopify/ProductVariant/${id}`,
  availableForSale,
  price: { amount: "25.50", currencyCode: "USD" },
  selectedOptions: [
    { name: "Color", value: color },
    { name: "Size", value: size },
  ],
  image: { url: `https://cdn.shopify.com/${color}.jpg` },
});
const product = (): ShopifyProduct => ({
  id: "gid://shopify/Product/1",
  title: "Training Tee",
  description: "BPF tee",
  updatedAt: "2026-01-15T12:00:00Z",
  category: null,
  featuredImage: { url: "https://cdn.shopify.com/tee.jpg" },
  variants: {
    nodes: [variant(11, "Black", "M"), variant(12, "Black", "L", false), variant(13, "White", "M")],
    pageInfo: { hasNextPage: false, endCursor: null },
  },
});
const checkoutResult = () => ({
  cartCreate: {
    cart: {
      checkoutUrl: `https://${shopifyConfig.storefrontDomain}/cart/c/test?key=opaque`,
      lines: {
        nodes: [{ quantity: 2, merchandise: { id: "gid://shopify/ProductVariant/11" } }],
        pageInfo: { hasNextPage: false },
      },
    },
    userErrors: [],
    warnings: [],
  },
});
const cartLines = [{ priceId: "gid://shopify/ProductVariant/11", quantity: 2 }];
const requested = [{ merchandiseId: "gid://shopify/ProductVariant/11", quantity: 2 }];

describe("Shopify store configuration", () => {
  it("preserves live branding and isolates development store destinations", () => {
    expect(resolveShopifyStoreConfig()).toEqual(shopifyConfig);
    expect(resolveShopifyStoreConfig(" BPF-DEVELOPMENT.myshopify.com ")).toMatchObject({
      storeDomain: "bpf-development.myshopify.com",
      storefrontDomain: "bpf-development.myshopify.com",
      customerAccountUrl: "https://bpf-development.myshopify.com/account",
      adminUrl: "https://bpf-development.myshopify.com/admin",
    });
  });

  it.each([
    "",
    "https://bpf-development.myshopify.com/",
    "bpf-development.myshopify.com.attacker.example",
    "user@bpf-development.myshopify.com",
    "bpf-development.myshopify.com:443",
    123,
  ])("rejects an invalid store domain without falling back to production: %s", (domain) => {
    expect(() => resolveShopifyStoreConfig(domain)).toThrow(/SHOPIFY_STORE_DOMAIN/);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Shopify catalog", () => {
  it.each([undefined, "tee"])(
    "keeps assigned and unassigned styles across pages and colors (search: %s)",
    async (search) => {
      const category = { id: "gid://shopify/TaxonomyCategory/aa-1-13-8", name: "T-Shirts" };
      const uncategorized = {
        id: "gid://shopify/TaxonomyCategory/na",
        name: "Nicht kategorisiert",
      };
      const nextPage = [
        { ...product(), id: "gid://shopify/Product/2", category },
        { ...product(), id: "gid://shopify/Product/3", category: uncategorized },
      ];
      const request: StorefrontRequest = async (query, { cursor }, schema) => {
        expect(query).toContain("category { id name }");
        expect(query).toContain("updatedAt");
        return schema.parse({
          products: {
            nodes: cursor ? nextPage : [product()],
            pageInfo: { hasNextPage: !cursor, endCursor: cursor ? null : "next" },
          },
        });
      };
      const catalog = await loadShopifyCatalog(request, search);
      expect(catalog.every((entry) => entry.updatedAt === Date.parse(product().updatedAt))).toBe(
        true,
      );
      const categories = catalog.map((entry) => entry.category);
      expect(categories).toEqual([null, null, category, category, null, null]);
    },
  );

  it.each([
    { id: "gid://shopify/Collection/1", name: "Collection" },
    { id: "gid://shopify/TaxonomyCategory/aa", name: " " },
  ])("rejects invalid taxonomy data: %j", (category) => {
    expect(shopifyProductSchema.safeParse({ ...product(), category }).success).toBe(false);
  });

  it("maps regular prices per variant and onto products without variant choices", () => {
    const p = product();
    p.variants.nodes = [
      {
        ...variant(11, "Black", "M"),
        price: { amount: "74.99", currencyCode: "USD" },
        compareAtPrice: { amount: "90.00", currencyCode: "USD" },
      },
      {
        ...variant(12, "Black", "L"),
        compareAtPrice: { amount: "30.00", currencyCode: "USD" },
      },
    ];
    const [card] = buildShopifyCatalog([p]);
    expect(card?.compareAtPrice).toBeUndefined();
    expect(card?.variants).toMatchObject([
      { priceId: "gid://shopify/ProductVariant/11", price: 7499, compareAtPrice: 9000 },
      { priceId: "gid://shopify/ProductVariant/12", price: 2550, compareAtPrice: 3000 },
    ]);
    p.variants.nodes = [{ ...p.variants.nodes[0]!, selectedOptions: [] }];
    expect(buildShopifyCatalog([p])[0]).toMatchObject({
      priceId: "gid://shopify/ProductVariant/11",
      price: 7499,
      compareAtPrice: 9000,
    });
  });

  it.each([
    undefined,
    null,
    { amount: "0.00", currencyCode: "USD" },
    { amount: "25.50", currencyCode: "USD" },
    { amount: "20.00", currencyCode: "USD" },
    { amount: "90.00", currencyCode: "CAD" },
  ])("omits a non-sale or different-currency compare-at price: %j", (compareAtPrice) => {
    const p = product();
    p.variants.nodes = [{ ...variant(11, "", ""), compareAtPrice, selectedOptions: [] }];
    expect(buildShopifyCatalog([p])[0]?.compareAtPrice).toBeUndefined();
    p.variants.nodes[0]!.selectedOptions = [{ name: "Size", value: "M" }];
    expect(buildShopifyCatalog([p])[0]?.variants?.[0]?.compareAtPrice).toBeUndefined();
  });

  it.each([
    { amount: "-90.00", currencyCode: "USD" },
    { amount: "90.001", currencyCode: "USD" },
    { amount: "NaN", currencyCode: "USD" },
    { amount: 90, currencyCode: "USD" },
    { amount: "90.00", currencyCode: "usd" },
    { amount: "9007199254740992.00", currencyCode: "USD" },
  ])("fails closed on malformed or unsafe compare-at money: %j", async (compareAtPrice) => {
    const p = product();
    const request: StorefrontRequest = async (_query, _vars, schema) =>
      schema.parse({
        products: {
          nodes: [
            {
              ...p,
              variants: {
                ...p.variants,
                nodes: [{ ...variant(11, "Black", "M"), compareAtPrice }],
              },
            },
          ],
          pageInfo: { hasNextPage: false, endCursor: null },
        },
      });
    await expect(loadShopifyCatalog(request)).rejects.toThrow();
  });

  it("preserves separate option values and colors swatches from Shopify, else the site palette", () => {
    const p = product();
    p.options = [
      { name: "Color", optionValues: [{ name: "Black", swatch: { color: "#101010" } }] },
    ];
    p.variants.nodes.push(variant(16, "navy", "M"));
    for (const v of p.variants.nodes) v.selectedOptions.push({ name: "Type", value: "Unisex" });
    const [black, white, navy] = buildShopifyCatalog([p]);
    expect(black).toMatchObject({
      color: "Black",
      colorHex: "#101010",
      variants: [
        {
          priceId: "gid://shopify/ProductVariant/11",
          options: [
            { name: "Size", value: "M" },
            { name: "Type", value: "Unisex" },
          ],
        },
        { priceId: "gid://shopify/ProductVariant/12" },
      ],
    });
    expect(navy?.colorHex).toBe(colorSwatches["Navy"]);
    expect(white?.colorHex).toBeUndefined();
  });

  it("keeps the color-card design and maps each size's identity, price, image and stock", () => {
    const catalog = buildShopifyCatalog([product()]);
    expect(catalog).toHaveLength(2);
    expect(catalog[0]).toMatchObject({
      style: "gid://shopify/Product/1",
      color: "Black",
      image: "https://cdn.shopify.com/Black.jpg",
      price: 2550,
      currency: "USD",
      optionLabel: "Size",
      variants: [
        { priceId: "gid://shopify/ProductVariant/11", label: "M", soldOut: false },
        { priceId: "gid://shopify/ProductVariant/12", label: "L", soldOut: true },
      ],
    });
    expect(catalog[1]?.color).toBe("White");
  });

  it("does not invent size choices for a default-only product", () => {
    const p = product();
    p.variants.nodes = [
      {
        ...variant(14, "", ""),
        selectedOptions: [{ name: "Title", value: "Default Title" }],
        availableForSale: false,
        image: null,
      },
    ];
    expect(buildShopifyCatalog([p])[0]).toMatchObject({
      id: p.id,
      priceId: "gid://shopify/ProductVariant/14",
      soldOut: true,
      image: "https://cdn.shopify.com/tee.jpg",
    });
    expect(buildShopifyCatalog([p])[0]?.variants).toBeUndefined();
  });

  it("labels arbitrary options and refuses mixed currency totals", () => {
    const p = product();
    p.variants.nodes = [
      {
        ...variant(15, "", ""),
        selectedOptions: [
          { name: "Material", value: "Cotton" },
          { name: "Fit", value: "Regular" },
        ],
      },
    ];
    expect(buildShopifyCatalog([p])[0]).toMatchObject({
      optionLabel: "Options",
      variants: [{ label: "Material: Cotton, Fit: Regular" }],
    });
    p.variants.nodes.push({
      ...variant(16, "", ""),
      price: { amount: "30.00", currencyCode: "CAD" },
    });
    expect(() => buildShopifyCatalog([p])).toThrow(/currencies/);
  });

  it("reads subsequent product and variant pages without losing variants", async () => {
    const p = product();
    p.variants.nodes = [variant(11, "Black", "M")];
    p.variants.pageInfo = { hasNextPage: true, endCursor: "variants-1" };
    const responses = [
      { products: { nodes: [p], pageInfo: { hasNextPage: true, endCursor: "products-1" } } },
      {
        node: {
          variants: {
            nodes: [variant(12, "Black", "L")],
            pageInfo: { hasNextPage: false, endCursor: null },
          },
        },
      },
      { products: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } } },
    ];
    const variables: Record<string, unknown>[] = [];
    const request: StorefrontRequest = async (query, vars, schema) => {
      expect(query).toContain("compareAtPrice { amount currencyCode }");
      variables.push(vars);
      return schema.parse(responses.shift());
    };
    const catalog = await loadShopifyCatalog(request);
    expect(catalog[0]?.variants).toHaveLength(2);
    expect(variables).toEqual([
      { cursor: null, country: "US" },
      { id: p.id, cursor: "variants-1", country: "US" },
      { cursor: "products-1", country: "US" },
    ]);
  });

  it("fails explicitly when pagination would repeat a page", async () => {
    const request: StorefrontRequest = async (_query, _vars, schema) =>
      schema.parse({
        products: { nodes: [], pageInfo: { hasNextPage: true, endCursor: "same" } },
      });
    await expect(loadShopifyCatalog(request)).rejects.toThrow(/pagination/);
  });

  it("searches only products by relevance, includes sold-out items and paginates results and variants", async () => {
    const p = product();
    p.variants.nodes = [variant(11, "Black", "M", false)];
    p.variants.pageInfo = { hasNextPage: true, endCursor: "variants-1" };
    const responses = [
      { products: { nodes: [p], pageInfo: { hasNextPage: true, endCursor: "search-1" } } },
      {
        node: {
          variants: {
            nodes: [variant(12, "Black", "L", false)],
            pageInfo: { hasNextPage: false, endCursor: null },
          },
        },
      },
      { products: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } } },
    ];
    const calls: { query: string; variables: Record<string, unknown> }[] = [];
    const request: StorefrontRequest = async (query, variables, schema) => {
      calls.push({ query, variables });
      return schema.parse(responses.shift());
    };
    const catalog = await loadShopifyCatalog(request, "  training tee  ");
    expect(catalog[0]).toMatchObject({ name: "Training Tee", soldOut: true });
    expect(catalog[0]?.variants).toHaveLength(2);
    expect(calls[0]?.query).toContain("products: search(");
    expect(calls[0]?.query).toContain("types: [PRODUCT]");
    expect(calls[0]?.query).toContain("sortKey: RELEVANCE");
    expect(calls[0]?.query).toContain("unavailableProducts: SHOW");
    expect(calls.map((call) => call.variables)).toEqual([
      { cursor: null, country: "US", query: "training tee" },
      { id: p.id, cursor: "variants-1", country: "US" },
      { cursor: "search-1", country: "US", query: "training tee" },
    ]);
  });

  it("validates search input before making a Storefront request", async () => {
    const request = vi.fn();
    for (const search of ["", "   ", "a".repeat(SHOP_SEARCH_MAX_LENGTH + 1)]) {
      await expect(loadShopifyCatalog(request, search)).rejects.toThrow();
    }
    expect(request).not.toHaveBeenCalled();
    expect(shopifySearchSchema.safeParse(null).success).toBe(false);
    expect(shopifySearchSchema.parse("a".repeat(SHOP_SEARCH_MAX_LENGTH))).toHaveLength(
      SHOP_SEARCH_MAX_LENGTH,
    );
  });

  it("distinguishes no matches from a failed search", async () => {
    const empty: StorefrontRequest = async (_query, _variables, schema) =>
      schema.parse({
        products: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } },
      });
    await expect(loadShopifyCatalog(empty, "unknown")).resolves.toEqual([]);
    const failed: StorefrontRequest = async () => {
      throw new Error("Storefront unavailable");
    };
    await expect(loadShopifyCatalog(failed, "tee")).rejects.toThrow("Storefront unavailable");
  });
});

describe("Shopify checkout", () => {
  it("uses the selected store's checkout allowlist instead of the live store", async () => {
    vi.stubGlobal("__env__", undefined);
    vi.stubEnv("SHOPIFY_STORE_DOMAIN", "bpf-development.myshopify.com");
    const response = checkoutResult();
    response.cartCreate.cart.checkoutUrl = "https://bpf-development.myshopify.com/cart/c/test";
    const request: StorefrontRequest = async (_query, _vars, schema) => schema.parse(response);
    await expect(
      createShopifyCheckout(cartLines, buildShopifyCatalog([product()]), request),
    ).resolves.toEqual({ url: response.cartCreate.cart.checkoutUrl });
    response.cartCreate.cart.checkoutUrl = checkoutResult().cartCreate.cart.checkoutUrl;
    await expect(
      createShopifyCheckout(cartLines, buildShopifyCatalog([product()]), request),
    ).rejects.toThrow(/destination/);
  });

  it("sends only allowlisted variant IDs and quantities, never a browser-supplied price", async () => {
    let variables: Record<string, unknown> | undefined;
    const request: StorefrontRequest = async (_query, vars, schema) => {
      variables = vars;
      return schema.parse(checkoutResult());
    };
    await expect(
      createShopifyCheckout(
        [{ ...cartLines[0], price: 1 }],
        buildShopifyCatalog([product()]),
        request,
      ),
    ).resolves.toEqual({ url: checkoutResult().cartCreate.cart.checkoutUrl });
    expect(variables).toEqual({
      input: { lines: requested, buyerIdentity: { countryCode: "US" } },
    });
    expect(() =>
      shopifyCartInput(
        [{ priceId: "gid://shopify/ProductVariant/999", quantity: 1 }],
        buildShopifyCatalog([product()]),
      ),
    ).toThrow(/no longer available/);
    const legacy: Product[] = [
      { id: "old", name: "Old", description: "", price: 100, priceId: "price_old" },
    ];
    expect(() => shopifyCartInput([{ priceId: "price_old", quantity: 1 }], legacy)).toThrow(
      /old item/,
    );
  });

  it("blocks checkout when Shopify reduces stock quantities or omits an item", () => {
    const data = checkoutResult();
    data.cartCreate.cart.lines.nodes[0]!.quantity = 1;
    expect(() => shopifyCheckoutUrl(shopifyCartSchema.parse(data), requested)).toThrow(
      /limited stock/,
    );
    data.cartCreate.cart.lines.nodes = [];
    expect(() => shopifyCheckoutUrl(shopifyCartSchema.parse(data), requested)).toThrow(
      /limited stock/,
    );
  });

  it("blocks checkout on Shopify user errors, warnings and truncated carts", () => {
    const base = checkoutResult();
    expect(() =>
      shopifyCheckoutUrl(
        shopifyCartSchema.parse({
          cartCreate: {
            ...base.cartCreate,
            userErrors: [{ code: "INVALID", message: "Unavailable" }],
          },
        }),
        requested,
      ),
    ).toThrow(/couldn't accept/);
    expect(() =>
      shopifyCheckoutUrl(
        shopifyCartSchema.parse({
          cartCreate: {
            ...base.cartCreate,
            warnings: [{ code: "MERCHANDISE_NOT_ENOUGH_STOCK", message: "Stock changed" }],
          },
        }),
        requested,
      ),
    ).toThrow(/couldn't accept/);
    base.cartCreate.cart.lines.pageInfo.hasNextPage = true;
    expect(() => shopifyCheckoutUrl(shopifyCartSchema.parse(base), requested)).toThrow(
      /incomplete/,
    );
  });

  it.each([
    "http://shop.beyondphysicalfitness.com/checkout",
    "https://shop.beyondphysicalfitness.com.attacker.example/checkout",
    "https://attacker.example/checkout",
    "https://user:password@shop.beyondphysicalfitness.com/checkout",
    "https://shop.beyondphysicalfitness.com:444/checkout",
  ])("rejects an unexpected checkout destination: %s", (url) => {
    const data = checkoutResult();
    data.cartCreate.cart.checkoutUrl = url;
    expect(() => shopifyCheckoutUrl(shopifyCartSchema.parse(data), requested)).toThrow(
      /destination/,
    );
  });
});

describe("Shopify transport", () => {
  it("preserves newer search membership when a full refresh races older searches", async () => {
    vi.stubGlobal("__env__", undefined);
    vi.stubEnv("SHOPIFY_STOREFRONT_ACCESS_TOKEN", "search-membership-order-test-token");
    vi.stubEnv("SHOPIFY_STORE_DOMAIN", "membership-order.myshopify.com");
    const tee = product();
    const cap: ShopifyProduct = {
      ...product(),
      id: "gid://shopify/Product/2",
      title: "Cap",
      variants: {
        nodes: [variant(21, "Black", "M")],
        pageInfo: { hasNextPage: false, endCursor: null },
      },
    };
    const envelope = (products: ShopifyProduct[]) =>
      Response.json({
        data: {
          products: { nodes: products, pageInfo: { hasNextPage: false, endCursor: null } },
        },
      });
    const finish: ((response: Response) => void)[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            finish.push(resolve);
          }),
      ),
    );
    const older = getShopifyCatalog("tee");
    const newer = getShopifyCatalog("tee");
    const full = getShopifyCatalog(undefined, { fresh: true });
    finish[1]!(envelope([tee, cap]));
    await newer;
    finish[2]!(envelope([tee, cap]));
    await full;
    finish[0]!(envelope([tee]));
    expect(new Set((await older).map((entry) => entry.name))).toEqual(
      new Set(["Training Tee", "Cap"]),
    );
    expect(new Set((await getShopifyCatalog("tee")).map((entry) => entry.name))).toEqual(
      new Set(["Training Tee", "Cap"]),
    );
  });

  it.each([undefined, "tee"])(
    "does not let an older %s response overwrite fresh stock",
    async (search) => {
      vi.stubGlobal("__env__", undefined);
      vi.stubEnv("SHOPIFY_STOREFRONT_ACCESS_TOKEN", `ordered-detail-${search ?? "full"}-token`);
      vi.stubEnv("SHOPIFY_STORE_DOMAIN", "ordered-detail.myshopify.com");
      const envelope = (available: boolean) => {
        const current = product();
        current.variants.nodes = current.variants.nodes.map((entry) => ({
          ...entry,
          availableForSale: available,
        }));
        return Response.json({
          data: {
            products: {
              nodes: [current],
              pageInfo: { hasNextPage: false, endCursor: null },
            },
          },
        });
      };
      let finishOld: (response: Response) => void = () => {
        throw new Error("Old request has not started");
      };
      vi.stubGlobal(
        "fetch",
        vi
          .fn()
          .mockImplementationOnce(
            () =>
              new Promise<Response>((resolve) => {
                finishOld = resolve;
              }),
          )
          .mockResolvedValue(envelope(false)),
      );
      const old = getShopifyCatalog(search);
      expect((await getShopifyCatalog(undefined, { fresh: true }))[0]?.soldOut).toBe(true);
      finishOld(envelope(true));
      expect((await old)[0]?.soldOut).toBe(true);
      expect((await getShopifyCatalog())[0]?.soldOut).toBe(true);
    },
  );

  it("refreshes detail navigation past a newer search without caching filtered results as the full catalog", async () => {
    vi.stubGlobal("__env__", undefined);
    vi.stubEnv("SHOPIFY_STOREFRONT_ACCESS_TOKEN", "fresh-detail-test-token");
    vi.stubEnv("SHOPIFY_STORE_DOMAIN", "fresh-detail.myshopify.com");
    let available = true;
    const fetcher = vi.fn(async () => {
      const current = product();
      current.variants.nodes = current.variants.nodes.map((entry) => ({
        ...entry,
        availableForSale: available,
        price: { ...entry.price, amount: available ? "25.50" : "42.00" },
      }));
      return Response.json({
        data: {
          products: {
            nodes: [current],
            pageInfo: { hasNextPage: false, endCursor: null },
          },
        },
      });
    });
    vi.stubGlobal("fetch", fetcher);
    expect((await getShopifyCatalog())[0]?.soldOut).toBe(false);
    expect((await getShopifyCatalog("tee"))[0]?.soldOut).toBe(false);
    available = false;
    expect((await getShopifyCatalog("training tee"))[0]?.soldOut).toBe(true);
    const fresh = await getShopifyCatalog(undefined, { fresh: true });
    expect(fresh[0]).toMatchObject({ soldOut: true, price: 4200 });
    expect(await getShopifyCatalog()).toEqual(fresh);
    expect((await getShopifyCatalog("tee"))[0]).toMatchObject({ soldOut: true, price: 4200 });
    expect(fetcher).toHaveBeenCalledTimes(4);
    fetcher.mockRejectedValueOnce(new Error("Shopify unavailable"));
    await expect(getShopifyCatalog(undefined, { fresh: true })).rejects.toThrow();
  });

  it.each(["catalog", "search"])(
    "keeps a newer searched color in the checkout catalog when %s loads first",
    async (first) => {
      vi.stubGlobal("__env__", undefined);
      vi.stubEnv("SHOPIFY_STOREFRONT_ACCESS_TOKEN", `search-checkout-${first}-test-token`);
      vi.stubEnv("SHOPIFY_STORE_DOMAIN", "search-checkout.myshopify.com");
      const updated = {
        ...product(),
        updatedAt: "2026-01-16T12:00:00Z",
        category: { id: "gid://shopify/TaxonomyCategory/aa-2", name: "Hats" },
        variants: {
          nodes: [variant(21, "Navy", "M"), variant(22, "Green", "M")],
          pageInfo: { hasNextPage: false, endCursor: null },
        },
      };
      const fetcher = vi.fn(async (_input: RequestInfo | URL, init: RequestInit) => {
        const { variables } = JSON.parse(String(init.body));
        return Response.json({
          data: {
            products: {
              nodes: [variables.query ? updated : product()],
              pageInfo: { hasNextPage: false, endCursor: null },
            },
          },
        });
      });
      vi.stubGlobal("fetch", fetcher);

      if (first === "catalog") await getShopifyCatalog();
      const search = await getShopifyCatalog("tee", { fresh: true });
      const full = await getShopifyCatalog();
      const navy = search.find((entry) => entry.color === "Navy")!;
      const variantId = navy.variants![0]!.priceId;

      expect(full).toEqual(search);
      expect(full.map((entry) => entry.color)).toEqual(["Navy", "Green"]);
      expect(shopifyCartInput([{ priceId: variantId, quantity: 1 }], full).lines).toEqual([
        { merchandiseId: variantId, quantity: 1 },
      ]);
      expect(fetcher).toHaveBeenCalledTimes(2);
    },
  );

  it("serves newer variants on a search cache hit without changing its matches or rank", async () => {
    vi.stubGlobal("__env__", undefined);
    vi.stubEnv("SHOPIFY_STOREFRONT_ACCESS_TOKEN", "cached-search-revisions-test-token");
    vi.stubEnv("SHOPIFY_STORE_DOMAIN", "cached-search-revisions.myshopify.com");
    const other = {
      ...product(),
      id: "gid://shopify/Product/2",
      title: "Cap",
      variants: { ...product().variants, nodes: [variant(20, "Red", "M")] },
    };
    const updated = {
      ...product(),
      updatedAt: "2026-01-16T12:00:00Z",
      category: { id: "gid://shopify/TaxonomyCategory/aa-2", name: "Hats" },
      variants: { ...product().variants, nodes: [variant(21, "Navy", "M")] },
    };
    const envelope = (nodes: ShopifyProduct[]) =>
      Response.json({
        data: { products: { nodes, pageInfo: { hasNextPage: false, endCursor: null } } },
      });
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(envelope([product(), other]))
      .mockResolvedValueOnce(envelope([other, product()]))
      .mockResolvedValueOnce(envelope([updated]));
    vi.stubGlobal("fetch", fetcher);
    await getShopifyCatalog();
    await getShopifyCatalog("gear");
    await getShopifyCatalog("navy");

    const results = await getShopifyCatalog("gear");
    expect(results).toEqual(buildShopifyCatalog([other, updated]));
    const variantId = results[1]!.variants![0]!.priceId;
    expect(
      shopifyCartInput([{ priceId: variantId, quantity: 1 }], await getShopifyCatalog()).lines,
    ).toEqual([{ merchandiseId: variantId, quantity: 1 }]);
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("caches searches separately from the full catalog, expires them and isolates store/token changes", async () => {
    vi.stubGlobal("__env__", undefined);
    vi.stubEnv("SHOPIFY_STOREFRONT_ACCESS_TOKEN", "search-cache-test-token");
    vi.stubEnv("SHOPIFY_STORE_DOMAIN", "search-development.myshopify.com");
    let title = "Search tee";
    const fetcher = vi.fn(async () =>
      Response.json({
        data: {
          products: {
            nodes: [{ ...product(), title }],
            pageInfo: { hasNextPage: false, endCursor: null },
          },
        },
      }),
    );
    vi.stubGlobal("fetch", fetcher);
    const clock = vi.spyOn(Date, "now").mockReturnValue(100_000);
    try {
      expect((await getShopifyCatalog("tee"))[0]?.name).toBe("Search tee");
      await getShopifyCatalog("  tee  ");
      expect(fetcher).toHaveBeenCalledTimes(1);
      title = "Full catalog tee";
      expect((await getShopifyCatalog())[0]?.name).toBe(title);
      expect((await getShopifyCatalog("tee"))[0]?.name).toBe("Full catalog tee");
      expect(fetcher).toHaveBeenCalledTimes(2);
      clock.mockReturnValue(160_001);
      title = "Refreshed tee";
      expect((await getShopifyCatalog("tee"))[0]?.name).toBe(title);
      expect(fetcher).toHaveBeenCalledTimes(3);
      vi.stubEnv("SHOPIFY_STORE_DOMAIN", "other-search-development.myshopify.com");
      await getShopifyCatalog("tee");
      expect(fetcher).toHaveBeenCalledTimes(4);
      vi.stubEnv("SHOPIFY_STOREFRONT_ACCESS_TOKEN", "rotated-search-test-token");
      await getShopifyCatalog("tee");
      expect(fetcher).toHaveBeenCalledTimes(5);
    } finally {
      clock.mockRestore();
    }
  });

  it("bounds the search cache instead of retaining arbitrary query strings indefinitely", async () => {
    vi.stubGlobal("__env__", undefined);
    vi.stubEnv("SHOPIFY_STOREFRONT_ACCESS_TOKEN", "bounded-search-test-token");
    const fetcher = vi.fn(async () =>
      Response.json({
        data: {
          products: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } },
        },
      }),
    );
    vi.stubGlobal("fetch", fetcher);
    for (let i = 0; i <= 20; i++) await getShopifyCatalog(`bounded-${i}`);
    expect(fetcher).toHaveBeenCalledTimes(21);
    await getShopifyCatalog("bounded-20");
    expect(fetcher).toHaveBeenCalledTimes(21);
    await getShopifyCatalog("bounded-0");
    expect(fetcher).toHaveBeenCalledTimes(22);
  });

  it("targets the configured store and does not reuse another store's cached catalog", async () => {
    vi.stubGlobal("__env__", undefined);
    vi.stubEnv("SHOPIFY_STOREFRONT_ACCESS_TOKEN", "catalog-domain-test-token");
    vi.stubEnv("SHOPIFY_STORE_DOMAIN", "bpf-development.myshopify.com");
    let title = "First store tee";
    const fetcher = vi.fn(async () =>
      Response.json({
        data: {
          products: {
            nodes: [{ ...product(), title }],
            pageInfo: { hasNextPage: false, endCursor: null },
          },
        },
      }),
    );
    vi.stubGlobal("fetch", fetcher);
    expect((await getShopifyCatalog())[0]?.name).toBe(title);
    await getShopifyCatalog();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledWith(
      `https://bpf-development.myshopify.com/api/${shopifyConfig.apiVersion}/graphql.json`,
      expect.anything(),
    );
    vi.stubEnv("SHOPIFY_STORE_DOMAIN", "other-development.myshopify.com");
    title = "Second store tee";
    expect((await getShopifyCatalog())[0]?.name).toBe(title);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("requires a Storefront token and keeps it in the server request header", async () => {
    vi.stubEnv("SHOPIFY_STOREFRONT_ACCESS_TOKEN", "");
    vi.stubGlobal("__env__", undefined);
    const fetcher = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.redirect === "error")
        throw new TypeError("The error redirect mode is not implemented in Workers.");
      return Response.json({ data: { value: true } });
    });
    vi.stubGlobal("fetch", fetcher);
    const { z } = await import("zod");
    const schema = z.object({ value: z.boolean() });
    await expect(requestStorefront("query Example { value }", {}, schema)).rejects.toThrow(
      /not configured/,
    );
    expect(fetcher).not.toHaveBeenCalled();
    vi.stubEnv("SHOPIFY_STOREFRONT_ACCESS_TOKEN", "public-storefront-test-token");
    await expect(requestStorefront("query Example { value }", {}, schema)).resolves.toEqual({
      value: true,
    });
    expect(fetcher).toHaveBeenCalledWith(
      `https://${shopifyConfig.storeDomain}/api/${shopifyConfig.apiVersion}/graphql.json`,
      expect.objectContaining({
        method: "POST",
        redirect: "manual",
        headers: expect.objectContaining({
          "X-Shopify-Storefront-Access-Token": "public-storefront-test-token",
        }),
      }),
    );
  });

  it("rejects redirects without following them or forwarding the Storefront token", async () => {
    vi.stubGlobal("__env__", undefined);
    vi.stubEnv("SHOPIFY_STOREFRONT_ACCESS_TOKEN", "public-storefront-test-token");
    const fetcher = vi.fn(
      async () =>
        new Response(null, {
          status: 302,
          headers: { location: "https://untrusted.example/graphql.json" },
        }),
    );
    vi.stubGlobal("fetch", fetcher);
    const { z } = await import("zod");
    await expect(
      requestStorefront("query Example { value }", {}, z.object({ value: z.boolean() })),
    ).rejects.toThrow("Shopify Storefront HTTP 302");
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledWith(
      `https://${shopifyConfig.storeDomain}/api/${shopifyConfig.apiVersion}/graphql.json`,
      expect.objectContaining({ redirect: "manual" }),
    );
  });

  it("does not treat HTTP or GraphQL errors as an empty successful catalog", async () => {
    vi.stubGlobal("__env__", undefined);
    vi.stubEnv("SHOPIFY_STOREFRONT_ACCESS_TOKEN", "public-storefront-test-token");
    const { z } = await import("zod");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("", { status: 429 })),
    );
    await expect(
      requestStorefront("query Example { value }", {}, z.object({ value: z.boolean() })),
    ).rejects.toThrow(/HTTP 429/);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ errors: [{ message: "Sensitive upstream detail" }] })),
    );
    await expect(
      requestStorefront("query Example { value }", {}, z.object({ value: z.boolean() })),
    ).rejects.toThrow("Shopify Storefront returned GraphQL errors.");
  });
});
