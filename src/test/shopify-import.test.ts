import { afterEach, describe, expect, it, vi } from "vitest";
import { AdminApiError } from "@/lib/admin-api";
import type { CatalogAction, ImportMatch } from "@/lib/admin-catalog-core";
import {
  ShopifyCsvError,
  htmlToText,
  normalizeSize,
  optionValueLabel,
  parseCsv,
  planShopifyImport,
  readShopifyCsv,
  stockFrom,
  type ImportItem,
} from "@/lib/shopify-import-core";
import {
  copyShopifyPhoto,
  runShopifyImport,
  type ImportDeps,
  type ImportProgress,
} from "@/lib/shopify-import-run";

// ---------------------------------------------------------------- fixtures
const HEADER = [
  "Handle",
  "Title",
  "Body (HTML)",
  "Product Category",
  "Option1 Name",
  "Option1 Value",
  "Option1 Linked To",
  "Option2 Name",
  "Option2 Value",
  "Option2 Linked To",
  "Option3 Name",
  "Option3 Value",
  "Option3 Linked To",
  "Variant Inventory Tracker",
  "Variant Inventory Qty",
  "Variant Inventory Policy",
  "Variant Price",
  "Image Src",
  "Image Position",
  "Gift Card",
  "Variant Image",
  "Status",
];
type Row = Record<string, string>;
const quote = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const toCsv = (rows: Row[], header = HEADER) =>
  [header, ...rows.map((r) => header.map((h) => r[h] ?? ""))]
    .map((r) => r.map(quote).join(","))
    .join("\r\n");
const img = (name: string) => `https://cdn.shopify.com/s/files/1/0794/files/${name}.png?v=1`;

/** Like the real export: linked Size and Color handles with random suffixes, Type in between. */
function hoodRows(): Row[] {
  const rows: Row[] = [];
  for (const size of ["s-vhol3mvm", "2xl-ksvclkul"]) {
    for (const [type, price] of [
      ["Hoodie", "40.00"],
      ["Zip-Up", "45.00"],
    ] as const) {
      for (const color of ["black-qdelnnts", "carolina-blue"]) {
        rows.push({
          Handle: "bpf-logo-hoods",
          "Option1 Value": size,
          "Option2 Value": type,
          "Option3 Value": color,
          "Variant Inventory Tracker": "shopify",
          "Variant Inventory Qty":
            size.startsWith("2xl") && color === "carolina-blue" ? "-1" : "10",
          "Variant Inventory Policy": "deny",
          "Variant Price": price,
          "Variant Image": img(`${type}-${color}`),
        });
      }
    }
  }
  Object.assign(rows[0]!, {
    Title: "BPF Logo Hoods",
    "Body (HTML)": "<p>Warm &amp; <b>cozy</b>&nbsp;hood</p><script>alert(1)</script>",
    "Product Category": "Apparel & Accessories > Clothing Accessories > Hats",
    "Option1 Name": "Size",
    "Option1 Linked To": "product.metafields.shopify.size",
    "Option2 Name": "Type",
    "Option3 Name": "Color",
    "Option3 Linked To": "product.metafields.shopify.color-pattern",
    "Image Src": img("main"),
    "Image Position": "1",
    "Gift Card": "false",
    Status: "active",
  });
  return rows;
}

const one = (handle: string, extra: Row = {}): Row => ({
  Handle: handle,
  Title: handle,
  "Option1 Name": "Title",
  "Option1 Value": "Default Title",
  "Variant Price": "15.00",
  Status: "active",
  ...extra,
});

const planOf = (rows: Row[], header?: string[]) =>
  planShopifyImport(readShopifyCsv(toCsv(rows, header)));

// ---------------------------------------------------------------- CSV
describe("parseCsv", () => {
  it("handles quoted commas, quotes, line breaks, CRLF, a BOM and blank lines", () => {
    const text = '\uFEFFa,b,c\r\n"x, y","say ""hi""","line 1\nline 2"\r\n\r\n1,,3\n';
    expect(parseCsv(text)).toEqual([
      ["a", "b", "c"],
      ["x, y", 'say "hi"', "line 1\nline 2"],
      ["1", "", "3"],
    ]);
  });
});

describe("readShopifyCsv", () => {
  it("groups product, variant and photo rows by handle", () => {
    const [p] = readShopifyCsv(
      toCsv([
        ...hoodRows(),
        { Handle: "bpf-logo-hoods", "Image Src": img("back"), "Image Position": "3" },
        { Handle: "bpf-logo-hoods", "Image Src": img("side"), "Image Position": "2" },
      ]),
    );
    expect(p).toMatchObject({
      handle: "bpf-logo-hoods",
      title: "BPF Logo Hoods",
      status: "active",
      giftCard: false,
      options: [
        { name: "Size", linked: true },
        { name: "Type", linked: false },
        { name: "Color", linked: true },
      ],
      images: [img("main"), img("side"), img("back")],
    });
    // Photo-only rows aren't variants.
    expect(p!.variants).toHaveLength(8);
    expect(p!.variants[0]!.values).toEqual(["s-vhol3mvm", "Hoodie", "black-qdelnnts"]);
  });

  it("reads Shopify's newer column names too", () => {
    const header = ["URL handle", "Title", "Description", "Option1 name", "Option1 value", "Price"];
    const text = toCsv(
      [
        {
          "URL handle": "tee",
          Title: "Tee",
          Description: "Soft",
          "Option1 name": "Size",
          "Option1 value": "Small",
          Price: "20",
        },
        { "URL handle": "tee", "Option1 value": "Medium", Price: "20" },
      ],
      header,
    );
    const [p] = readShopifyCsv(text);
    expect(p).toMatchObject({ handle: "tee", bodyHtml: "Soft", options: [{ name: "Size" }] });
    expect(p!.variants.map((v) => v.values[0])).toEqual(["Small", "Medium"]);
  });

  it("refuses files that aren't a Shopify product export", () => {
    expect(() => readShopifyCsv("Name,Email\nA,a@example.com")).toThrow(ShopifyCsvError);
    expect(() => readShopifyCsv("")).toThrow(ShopifyCsvError);
  });
});

// ---------------------------------------------------------------- values
describe("value cleanup", () => {
  it("strips Shopify's random handle suffixes but keeps real words", () => {
    expect(optionValueLabel("black-qdelnnts", true)).toBe("Black");
    expect(optionValueLabel("s-vhol3mvm", true)).toBe("S");
    expect(optionValueLabel("carolina-blue", true)).toBe("Carolina Blue");
    expect(optionValueLabel("midnight-burgundy", true)).toBe("Midnight Burgundy");
    expect(optionValueLabel("dri-fit", false)).toBe("Dri-Fit");
    expect(optionValueLabel("Zip-Up", false)).toBe("Zip-Up");
  });

  it("maps size names to the shop's standard sizes", () => {
    expect(
      ["Small", "m", "X-Large", "XX-Large", "2xl", "XXX-Large", "One Size"].map(normalizeSize),
    ).toEqual(["S", "M", "XL", "XXL", "XXL", "3XL", "One Size"]);
  });

  it("starts stock from Shopify's count, unlimited when it isn't tracked", () => {
    const v = (inventoryQty: string, inventoryTracker = "shopify", inventoryPolicy = "deny") => ({
      inventoryQty,
      inventoryTracker,
      inventoryPolicy,
    });
    expect(stockFrom(v("7"))).toBe(7);
    expect(stockFrom(v("-2"))).toBe(0);
    expect(stockFrom(v(""))).toBe(0);
    expect(stockFrom(v("7", ""))).toBeNull();
    expect(stockFrom(v("7", "shopify", "continue"))).toBeNull();
  });

  it("turns description HTML into plain text", () => {
    expect(htmlToText("<p>Tom &amp; Jerry&#39;s <i>tee</i></p><style>p{}</style>&#x2764;")).toBe(
      "Tom & Jerry's tee ❤",
    );
  });
});

// ---------------------------------------------------------------- plan
describe("planShopifyImport", () => {
  it("splits an extra option into items, with colors, sizes, prices, stock and photos", () => {
    const { items, skipped } = planOf(hoodRows());
    expect(skipped).toEqual([]);
    expect(items.map((i) => [i.name, i.importKey])).toEqual([
      ["BPF Logo Hoods (Hoodie)", "shopify:bpf-logo-hoods:hoodie"],
      ["BPF Logo Hoods (Zip-Up)", "shopify:bpf-logo-hoods:zip-up"],
    ]);
    const zip = items[1]!;
    expect(zip).toMatchObject({
      description: "Warm & cozy hood",
      taxCategory: "clothing",
      status: "active",
      notes: ["Oversold sizes (below 0 in Shopify) start at 0."],
    });
    expect(zip.colors).toEqual([
      {
        color: "Black",
        colorHex: "#000000",
        photo: img("Zip-Up-black-qdelnnts"),
        sizes: [
          { label: "S", price: 4500, inStock: 10 },
          { label: "XXL", price: 4500, inStock: 10 },
        ],
      },
      {
        color: "Carolina Blue",
        colorHex: "#7bafd4",
        photo: img("Zip-Up-carolina-blue"),
        sizes: [
          { label: "S", price: 4500, inStock: 10 },
          { label: "XXL", price: 4500, inStock: 0 },
        ],
      },
    ]);
  });

  it("skips gift cards and products with two color choices, saying why", () => {
    const bundle: Row[] = [
      {
        ...one("bpf-bundle"),
        Title: "BPF Bundle",
        "Option1 Name": "Size",
        "Option1 Value": "Small",
        "Option2 Name": "Tee Color",
        "Option2 Value": "Black",
        "Option3 Name": "Zip Up Color",
        "Option3 Value": "Pink",
      },
    ];
    const { items, skipped } = planOf([...bundle, one("gift", { "Gift Card": "true" })]);
    expect(items).toEqual([]);
    expect(skipped).toEqual([
      {
        name: "BPF Bundle",
        reason: expect.stringMatching(/2 color choices \(Tee Color, Zip Up Color\)/),
      },
      { name: "gift", reason: "Gift cards can't be sold in the shop." },
    ]);
  });

  it("imports a product without options as one size", () => {
    const { items } = planOf([
      one("shaker", { "Product Category": "Home & Garden", Status: "draft" }),
    ]);
    expect(items).toEqual([
      expect.objectContaining({
        name: "shaker",
        importKey: "shopify:shaker",
        taxCategory: "general",
        status: "draft",
        colors: [
          {
            color: null,
            colorHex: null,
            photo: null,
            sizes: [{ label: null, price: 1500, inStock: null }],
          },
        ],
        notes: [
          "No photo; add one after importing.",
          "Shopify doesn't track this stock, so it imports as unlimited.",
        ],
      }),
    ]);
  });

  it("skips what the shop can't hold: too many colors, long sizes, low prices", () => {
    const colors = Array.from({ length: 13 }, (_, i) => ({
      ...one("rainbow", { Title: i ? "" : "Rainbow" }),
      "Option1 Name": i ? "" : "Color",
      "Option1 Value": `Color ${i}`,
    }));
    const longSize = {
      ...one("long"),
      "Option1 Name": "Size",
      "Option1 Value": "Extra Extra Huge",
    };
    const cheap = one("cheap", { "Variant Price": "0.25" });
    const { items, skipped } = planOf([...colors, longSize, cheap]);
    expect(items).toEqual([]);
    expect(skipped.map((s) => s.reason)).toEqual([
      "It has 13 colors; a shop item can have 12.",
      'Size "Extra Extra Huge" is longer than 12 characters.',
      'Prices must be $0.50 to $10,000 (found "0.25").',
    ]);
  });

  it("uses the main photo for colors without one and ignores photos off Shopify's CDN", () => {
    const rows = hoodRows().map((r) => ({ ...r, "Variant Image": "" }));
    rows[1]!["Variant Image"] = "https://evil.example/x.png";
    const { items } = planOf(rows);
    expect(items[0]!.colors.map((c) => c.photo)).toEqual([img("main"), img("main")]);
    expect(items[0]!.notes).toEqual(
      expect.arrayContaining([
        "Photos that aren't on Shopify's image server are left out.",
        "Colors without their own photo use the main photo.",
      ]),
    );
  });
});

// ---------------------------------------------------------------- runner
const item = (
  name: string,
  colors: (string | null)[],
  photo: (c: string | null) => string | null = (c) => img(`${c}`),
): ImportItem => ({
  importKey: `shopify:${name.toLowerCase()}`,
  name,
  description: "",
  taxCategory: "clothing",
  status: "active",
  notes: [],
  colors: colors.map((color) => ({
    color,
    colorHex: null,
    photo: photo(color),
    sizes: [{ label: "S", price: 2500, inStock: 3 }],
  })),
});

function fakeDeps(
  fail: (a: CatalogAction) => Error | undefined = () => undefined,
  earlier: (importKey: string) => ImportMatch | null = () => null,
) {
  const actions: CatalogAction[] = [];
  let n = 0;
  const deps: ImportDeps = {
    catalogAction: vi.fn(async (a: CatalogAction) => {
      actions.push(a);
      const error = fail(a);
      if (error) throw error;
      return a.action === "createProduct"
        ? { key: `style-${++n}`, productIds: [`prod_${n}`] }
        : { key: "x" };
    }),
    findImport: vi.fn(async (importKey: string) => earlier(importKey)),
    copyPhoto: vi.fn(
      async (url: string) => `https://files.stripe.com/links/${url.split("/").pop()}`,
    ),
  };
  return { deps, actions };
}

describe("runShopifyImport", () => {
  it("creates the first color, adds the others one request each, and copies each photo once", async () => {
    const { deps, actions } = fakeDeps();
    const progress: number[] = [];
    const tee = item("Tee", ["Black", "Pink"]);
    const tee2 = item("Tee2", ["Black"]);
    const results = await runShopifyImport(
      [tee, tee2],
      { visible: false, onProgress: (p) => progress.push(p.done) },
      deps,
    );

    expect(results).toEqual([
      { name: "Tee", status: "created", key: "style-1", message: "Created with 2 colors." },
      { name: "Tee2", status: "created", key: "style-2", message: "Created." },
    ]);
    expect(actions[0]).toMatchObject({
      action: "createProduct",
      name: "Tee",
      visible: false,
      importKey: "shopify:tee",
      colors: [
        {
          color: "Black",
          imageUrl: "https://files.stripe.com/links/Black.png?v=1",
          sizes: tee.colors[0]!.sizes,
        },
      ],
    });
    expect(actions[1]).toMatchObject({
      action: "addColor",
      sourceProductId: "prod_1",
      color: "Pink",
      imageUrl: "https://files.stripe.com/links/Pink.png?v=1",
      sizes: tee.colors[1]!.sizes,
    });
    // Black's photo is shared by both items.
    expect(deps.copyPhoto).toHaveBeenCalledTimes(2);
    expect(progress.at(-1)).toBe(3);
  });

  it("creates products without colors as one product", async () => {
    const { deps, actions } = fakeDeps();
    await runShopifyImport([item("Shaker", [null], () => null)], { visible: true }, deps);
    expect(actions).toHaveLength(1);
    expect(actions[0]).toMatchObject({ action: "createProduct", visible: true, imageUrl: null });
    expect(actions[0]).not.toHaveProperty("colors");
  });

  it("skips items already imported and keeps going when a photo can't be copied", async () => {
    const { deps } = fakeDeps((a) =>
      a.action === "createProduct" && a.name === "Old"
        ? new AdminApiError("Already imported.", 409)
        : undefined,
    );
    deps.copyPhoto = vi.fn(async () => {
      throw new Error("blocked");
    });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const results = await runShopifyImport(
      [item("Old", ["Black"]), item("New", ["Red"])],
      { visible: false },
      deps,
    );
    expect(results.map((r) => [r.status, r.message])).toEqual([
      ["skipped", "Already imported."],
      ["created", "Created. 1 photo couldn't be copied; add it on its page."],
    ]);
  });

  it("reports a color that fails, with what was created", async () => {
    const { deps } = fakeDeps((a) =>
      a.action === "addColor" && a.color === "Red"
        ? new AdminApiError("Stripe is down", 502)
        : undefined,
    );
    const [result] = await runShopifyImport(
      [item("Tee", ["Black", "Pink", "Red", "Gold"])],
      { visible: false },
      deps,
    );
    expect(result).toEqual({
      name: "Tee",
      status: "failed",
      key: "style-1",
      message:
        "Created 2 of 4 colors; Red failed (Stripe is down). Import the file again to add the rest.",
    });
  });

  it("resumes an earlier import: adds only missing colors and copies only their photos", async () => {
    const { deps, actions } = fakeDeps(undefined, (key) =>
      key === "shopify:tee"
        ? {
            key: "tee",
            colors: [
              { productId: "prod_9", color: "black", active: true },
              // Archived by the admin since: stays archived.
              { productId: "prod_10", color: "Gold", active: false },
            ],
          }
        : key === "shopify:shaker"
          ? { key: "prod_8", colors: [{ productId: "prod_8", color: null, active: true }] }
          : key === "shopify:cap"
            ? { key: null, colors: [{ productId: "prod_7", color: "Red", active: false }] }
            : null,
    );
    const results = await runShopifyImport(
      [
        item("Tee", ["Black", "Pink", "Gold", "Red"]),
        item("Shaker", [null]),
        item("Cap", ["Red", "Blue"]),
      ],
      { visible: false },
      deps,
    );
    expect(results).toEqual([
      {
        name: "Tee",
        status: "created",
        key: "tee",
        message: "Added missing colors Pink, Red to the earlier import.",
      },
      { name: "Shaker", status: "skipped", key: "prod_8", message: "Already imported." },
      { name: "Cap", status: "skipped", message: "Already imported, then archived." },
    ]);
    expect(actions.map((a) => [a.action, "color" in a ? a.color : null])).toEqual([
      ["addColor", "Pink"],
      ["addColor", "Red"],
    ]);
    expect(actions[0]).toMatchObject({ sourceProductId: "prod_9" });
    expect(deps.copyPhoto).toHaveBeenCalledTimes(2);
    expect(deps.copyPhoto).not.toHaveBeenCalledWith(img("Black"));
  });

  it("stops when the sign-in expires or the admin stops it", async () => {
    const expired = fakeDeps((a) =>
      a.action === "createProduct" && a.name === "B"
        ? new AdminApiError("Sign in again.", 401)
        : undefined,
    );
    const items = [item("A", ["Black"]), item("B", ["Black"]), item("C", ["Black"])];
    expect(
      (await runShopifyImport(items, { visible: false }, expired.deps)).map((r) => r.status),
    ).toEqual(["created", "failed", "failed"]);
    expect(expired.actions).toHaveLength(2);

    const stopper = new AbortController();
    const { deps, actions } = fakeDeps();
    const seen: ImportProgress[] = [];
    const results = await runShopifyImport(
      items,
      {
        visible: false,
        signal: stopper.signal,
        onProgress: (p) => {
          seen.push(p);
          stopper.abort();
        },
      },
      deps,
    );
    expect(results.map((r) => r.message)).toEqual([
      "Created.",
      "Not imported (stopped).",
      "Not imported (stopped).",
    ]);
    expect(actions).toHaveLength(1);
    // The final report fills the bar but still names the last item actually imported.
    expect(seen.at(-1)).toMatchObject({ done: 3, total: 3, item: 1, name: "A" });
  });
});

describe("copyShopifyPhoto", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("only downloads from Shopify's CDN, resized, then uploads into Stripe", async () => {
    const fetchMock = vi.fn(async (url: string, _init?: RequestInit) =>
      url.startsWith("https://cdn.shopify.com/")
        ? new Response(new Uint8Array([0xff, 0xd8, 0xff]), {
            headers: { "content-type": "image/jpeg" },
          })
        : Response.json({ url: "https://files.stripe.com/links/x" }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(copyShopifyPhoto("https://evil.example/a.png")).rejects.toThrow(/Shopify/);
    await expect(copyShopifyPhoto("http://cdn.shopify.com/a.png")).rejects.toThrow(/Shopify/);
    expect(fetchMock).not.toHaveBeenCalled();

    expect(await copyShopifyPhoto(img("main"))).toBe("https://files.stripe.com/links/x");
    expect(fetchMock.mock.calls[0]![0]).toBe(`${img("main")}&width=1600`);
    expect(fetchMock.mock.calls[0]![1]).toMatchObject({ credentials: "omit" });
    expect(fetchMock.mock.calls[1]![0]).toBe("/api/admin/photo");
  });
});
