/**
 * Pure logic for importing products from a Shopify product CSV export (Shopify admin →
 * Products → Export). Reads the file, then plans the shop items to create with the existing
 * catalog actions (./admin-catalog-core.ts). No network; runs in the browser and in tests.
 *
 * Mapping to the shop's model (./catalog-core.ts):
 * - A Color option → one color per value (each its own Stripe product), grouped as one item.
 * - A Size option (or else the only other option) → the item's sizes, with each variant's
 *   price and stock.
 * - Any further option (e.g. Fabric, Type) → a separate item per value, named
 *   "Title (Value)", since the shop has one size choice per item.
 * - Gift cards, products with two color options, and anything over the shop's limits are
 *   skipped with the reason.
 *
 * Reads both Shopify's older headers ("Handle", "Variant Price", …) and the newer ones
 * ("URL handle", "Price", …).
 */
import {
  MAX_COLORS,
  MAX_PRICE_CENTS,
  MAX_SIZES,
  MIN_PRICE_CENTS,
  colorsProblem,
  sizesProblem,
  type TaxCategory,
} from "./admin-catalog-core";

export type ShopifyVariant = {
  /** One value per entry of the product's `options`. */
  values: string[];
  price: string;
  inventoryQty: string;
  inventoryTracker: string;
  inventoryPolicy: string;
  image: string;
};

export type ShopifyProduct = {
  handle: string;
  title: string;
  bodyHtml: string;
  category: string;
  /** "active", "draft" or "archived". */
  status: string;
  giftCard: boolean;
  /** `linked`: the values are Shopify metaobject handles (e.g. "black-qdelnnts"). */
  options: { name: string; linked: boolean }[];
  variants: ShopifyVariant[];
  /** Product photos in Shopify's order. */
  images: string[];
};

export type ImportSize = { label: string | null; price: number; inStock: number | null };
export type ImportColor = {
  /** null for a product without colors (then it is the only entry). */
  color: string | null;
  colorHex: string | null;
  /** Shopify CDN photo to copy into Stripe. */
  photo: string | null;
  sizes: ImportSize[];
};
export type ImportItem = {
  /** Stored on the Stripe products (metadata `import_key`) so it's never imported twice. */
  importKey: string;
  name: string;
  description: string;
  taxCategory: TaxCategory;
  colors: ImportColor[];
  /** Shopify status; only "active" items are selected by default. */
  status: string;
  /** Things the admin should know (nothing blocking). */
  notes: string[];
};
export type SkippedImport = { name: string; reason: string };
export type ImportPlan = { items: ImportItem[]; skipped: SkippedImport[] };

export class ShopifyCsvError extends Error {}

/** Biggest export the admin page reads (a store with thousands of variants is a few MB). */
export const MAX_CSV_BYTES = 10 * 1024 * 1024;
export const MAX_DESCRIPTION = 500;
const MAX_NAME = 100;
const MAX_SIZE_LABEL = 12;
const MAX_COLOR_NAME = 30;
const MAX_STOCK = 100_000;

// ---------------------------------------------------------------- CSV

/** RFC 4180 CSV: quoted fields may hold commas, quotes ("") and line breaks. */
export function parseCsv(text: string): string[][] {
  const s = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (s[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

/** Header names, lower case: older export first, then the newer one. */
const COLUMNS = {
  handle: ["handle", "url handle"],
  title: ["title"],
  body: ["body (html)", "description"],
  category: ["product category"],
  status: ["status"],
  giftCard: ["gift card"],
  price: ["variant price", "price"],
  inventoryQty: ["variant inventory qty", "inventory quantity"],
  inventoryTracker: ["variant inventory tracker", "inventory tracker"],
  inventoryPolicy: ["variant inventory policy", "continue selling when out of stock"],
  image: ["image src", "product image url"],
  imagePosition: ["image position"],
  variantImage: ["variant image", "variant image url"],
} as const;

/** Groups a Shopify product export's rows (product, variant and photo rows) by product. */
export function readShopifyCsv(text: string): ShopifyProduct[] {
  const [header, ...rows] = parseCsv(text);
  const index = new Map((header ?? []).map((h, i) => [h.trim().toLowerCase(), i]));
  const col = (names: readonly string[]) =>
    names.map((n) => index.get(n)).find((i) => i !== undefined) ?? -1;
  const c = Object.fromEntries(
    Object.entries(COLUMNS).map(([key, names]) => [key, col(names)]),
  ) as Record<keyof typeof COLUMNS, number>;
  if (c.handle < 0 || c.title < 0 || c.price < 0) {
    throw new ShopifyCsvError(
      "This isn't a Shopify product export (it needs the Handle, Title and Variant Price columns). In Shopify, go to Products → Export and choose CSV.",
    );
  }
  const optionCols = [1, 2, 3].map((i) => ({
    name: col([`option${i} name`]),
    value: col([`option${i} value`]),
    linked: col([`option${i} linked to`]),
  }));
  const get = (r: string[], i: number) => (i < 0 ? "" : (r[i] ?? "").trim());

  const products = new Map<
    string,
    { product: ShopifyProduct; valueCols: number[]; images: { src: string; at: number }[] }
  >();
  for (const r of rows) {
    const handle = get(r, c.handle);
    if (!handle) continue;
    let entry = products.get(handle);
    if (!entry) {
      // Product-level columns (title, options, status…) are on the product's first row.
      const present = optionCols.filter((o) => get(r, o.name));
      entry = {
        product: {
          handle,
          title: get(r, c.title),
          bodyHtml: get(r, c.body),
          category: get(r, c.category),
          status: get(r, c.status).toLowerCase() || "active",
          giftCard: get(r, c.giftCard).toLowerCase() === "true",
          options: present.map((o) => ({
            name: get(r, o.name),
            linked: Boolean(get(r, o.linked)),
          })),
          variants: [],
          images: [],
        },
        valueCols: present.map((o) => o.value),
        images: [],
      };
      products.set(handle, entry);
    }
    if (get(r, c.price)) {
      entry.product.variants.push({
        values: entry.valueCols.map((i) => get(r, i)),
        price: get(r, c.price),
        inventoryQty: get(r, c.inventoryQty),
        inventoryTracker: get(r, c.inventoryTracker),
        inventoryPolicy: get(r, c.inventoryPolicy),
        image: get(r, c.variantImage),
      });
    }
    const src = get(r, c.image);
    if (src) {
      const at = Number.parseInt(get(r, c.imagePosition), 10);
      entry.images.push({ src, at: Number.isFinite(at) ? at : Number.MAX_SAFE_INTEGER });
    }
  }
  return [...products.values()].map(({ product, images }) => ({
    ...product,
    images: [...new Set(images.sort((a, b) => a.at - b.at).map((i) => i.src))],
  }));
}

// ---------------------------------------------------------------- values

/** Shopify's random suffix on some linked option handles: "black-qdelnnts", "s-vhol3mvm". */
function stripHandleSuffix(value: string) {
  const match = /^(.+)-([a-z0-9]{8})$/.exec(value);
  if (!match) return value;
  const suffix = match[2]!;
  const vowels = suffix.replace(/[^aeiou]/g, "").length;
  // Real words ("midnight-burgundy") have vowels; random suffixes have a digit or ≤ 1 vowel.
  return /\d/.test(suffix) || vowels <= 1 ? match[1]! : value;
}

const titleCase = (v: string) =>
  v.replace(/(^|[\s-])(\p{L})/gu, (_, sep: string, ch: string) => sep + ch.toUpperCase());

/** "carolina-blue" (linked) → "Carolina Blue", "dri-fit" → "Dri-Fit", "Zip-Up" stays. */
export function optionValueLabel(raw: string, linked: boolean) {
  let v = raw.trim();
  if (linked) v = stripHandleSuffix(v).replace(/-/g, " ");
  return v === v.toLowerCase() ? titleCase(v) : v;
}

const SIZE_ALIASES: Record<string, string> = {
  xxs: "XXS",
  "2xs": "XXS",
  xxsmall: "XXS",
  xs: "XS",
  xsmall: "XS",
  extrasmall: "XS",
  s: "S",
  sm: "S",
  small: "S",
  m: "M",
  md: "M",
  med: "M",
  medium: "M",
  l: "L",
  lg: "L",
  large: "L",
  xl: "XL",
  xlarge: "XL",
  extralarge: "XL",
  xxl: "XXL",
  "2xl": "XXL",
  xxlarge: "XXL",
  "2xlarge": "XXL",
  xxxl: "3XL",
  "3xl": "3XL",
  xxxlarge: "3XL",
  "3xlarge": "3XL",
  xxxxl: "4XL",
  "4xl": "4XL",
  "4xlarge": "4XL",
  "5xl": "5XL",
  "5xlarge": "5XL",
};

/** "Small" / "s" → "S", "X-Large" → "XL", "2xl" → "XXL" (the shop's standard sizes). */
export function normalizeSize(label: string) {
  return SIZE_ALIASES[label.toLowerCase().replace(/[\s.-]/g, "")] ?? label;
}

const COLOR_HEX: Record<string, string> = {
  black: "#000000",
  white: "#ffffff",
  gray: "#808080",
  grey: "#808080",
  "heather gray": "#9a9a9a",
  "heather grey": "#9a9a9a",
  charcoal: "#36454f",
  silver: "#c0c0c0",
  navy: "#1f2a44",
  "navy blue": "#1f2a44",
  blue: "#1e5bc6",
  royal: "#4169e1",
  "royal blue": "#4169e1",
  "carolina blue": "#7bafd4",
  "light blue": "#add8e6",
  "sky blue": "#87ceeb",
  teal: "#008080",
  turquoise: "#40e0d0",
  red: "#c8102e",
  maroon: "#800000",
  burgundy: "#800020",
  pink: "#f4a7c0",
  "hot pink": "#ff69b4",
  "light pink": "#ffb6c1",
  purple: "#6a0dad",
  lavender: "#b57edc",
  green: "#1b7f3b",
  "forest green": "#228b22",
  "kelly green": "#4cbb17",
  olive: "#708238",
  mint: "#98ff98",
  orange: "#f26722",
  gold: "#d4a017",
  yellow: "#ffd700",
  brown: "#6b4423",
  tan: "#d2b48c",
  beige: "#f5f5dc",
  cream: "#fffdd0",
  sand: "#c2b280",
  khaki: "#c3b091",
};

/** A swatch for common color names, or null (the admin can pick one later). */
export const colorHexFor = (color: string) => COLOR_HEX[color.trim().toLowerCase()] ?? null;

/** "25.00" → 2500 cents; undefined when it isn't an amount. */
export function priceCents(raw: string): number | undefined {
  const t = raw.trim().replace(/^\$/, "").replace(/,/g, "");
  if (!/^\d+(\.\d+)?$/.test(t)) return undefined;
  return Math.round(Number(t) * 100);
}

/** Stock to start with: null when Shopify doesn't track it (or keeps selling), else ≥ 0. */
export function stockFrom(
  v: Pick<ShopifyVariant, "inventoryQty" | "inventoryTracker" | "inventoryPolicy">,
) {
  if (!v.inventoryTracker || /^(continue|true|yes)$/i.test(v.inventoryPolicy)) return null;
  const n = Number.parseInt(v.inventoryQty, 10);
  // Unreadable counts start sold out rather than unlimited.
  return Number.isFinite(n) ? Math.min(Math.max(n, 0), MAX_STOCK) : 0;
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  trade: "™",
  reg: "®",
  copy: "©",
};

/** Shopify's description HTML as plain text (the shop shows descriptions as text). */
export function htmlToText(html: string) {
  return html
    .slice(0, 20_000)
    .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] !== "#") return ENTITIES[e.toLowerCase()] ?? m;
      const code =
        e[1] === "x" || e[1] === "X" ? Number.parseInt(e.slice(2), 16) : Number(e.slice(1));
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
    })
    .replace(/\s+/g, " ")
    .trim();
}

function shorten(text: string, max: number) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

export const SHOPIFY_IMAGE_HOST = "cdn.shopify.com";

/** Only photos on Shopify's CDN are copied (https, no credentials, default port). */
export function isShopifyImage(url: string) {
  try {
    const u = new URL(url);
    return (
      u.protocol === "https:" &&
      u.hostname === SHOPIFY_IMAGE_HOST &&
      !u.port &&
      !u.username &&
      !u.password
    );
  } catch {
    return false;
  }
}

/** The Shopify CDN photo resized so its longest side is about `width` px. */
export function shopifyImageUrl(url: string, width: number) {
  const u = new URL(url);
  u.searchParams.set("width", String(width));
  return u.toString();
}

const slug = (v: string) =>
  v
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "x";

// ---------------------------------------------------------------- plan

const COLOR_OPTION = /colou?r/i;
const SIZE_OPTION = /\bsize\b/i;

type Option = { name: string; linked: boolean; i: number };

/** The shop items to create from a Shopify export, plus what can't be imported and why. */
export function planShopifyImport(products: ShopifyProduct[]): ImportPlan {
  const plan: ImportPlan = { items: [], skipped: [] };
  for (const p of products) {
    const title = p.title || p.handle;
    const skip = (reason: string, name = title) => plan.skipped.push({ name, reason });
    if (p.giftCard) {
      skip("Gift cards can't be sold in the shop.");
      continue;
    }
    if (!p.variants.length) {
      skip("It has no variants with a price.");
      continue;
    }
    // Products without options have one variant named "Default Title".
    const options: Option[] = p.options
      .map((o, i) => ({ ...o, i }))
      .filter(
        (o) =>
          !(
            o.name.toLowerCase() === "title" &&
            p.variants.every((v) => v.values[o.i] === "Default Title")
          ),
      );
    const colorOptions = options.filter((o) => COLOR_OPTION.test(o.name));
    if (colorOptions.length > 1) {
      skip(
        `It has ${colorOptions.length} color choices (${colorOptions.map((o) => o.name).join(", ")}); a shop item has one. Add it with New product instead.`,
      );
      continue;
    }
    const color = colorOptions[0];
    const others = options.filter((o) => o !== color);
    const size = others.find((o) => SIZE_OPTION.test(o.name)) ?? others[0];
    const extras = others.filter((o) => o !== size);

    // One item per combination of the extra options (e.g. Fabric: Cotton / Dri-Fit).
    const groups = new Map<string, { values: string[]; variants: ShopifyVariant[] }>();
    for (const v of p.variants) {
      const values = extras.map((o) => optionValueLabel(v.values[o.i] ?? "", o.linked));
      const key = values.join("\n").toLowerCase();
      const group = groups.get(key) ?? { values, variants: [] };
      group.variants.push(v);
      groups.set(key, group);
    }
    for (const g of groups.values()) {
      const name = g.values.length ? `${title} (${g.values.join(" / ")})` : title;
      const result = planItem(p, name, g, { color, size, extras });
      if ("reason" in result) skip(result.reason, name);
      else plan.items.push(result);
    }
  }
  return plan;
}

function planItem(
  p: ShopifyProduct,
  name: string,
  group: { values: string[]; variants: ShopifyVariant[] },
  opts: { color: Option | undefined; size: Option | undefined; extras: Option[] },
): ImportItem | { reason: string } {
  const { color, size, extras } = opts;
  if (name.length > MAX_NAME) return { reason: `The name is longer than ${MAX_NAME} characters.` };
  const missing = [color, size, ...extras].find(
    (o) => o && group.variants.some((v) => !v.values[o.i]),
  );
  if (missing) return { reason: `Some variants have no ${missing.name}.` };
  const badPrice = group.variants.find((v) => {
    const cents = priceCents(v.price);
    return cents === undefined || cents < MIN_PRICE_CENTS || cents > MAX_PRICE_CENTS;
  });
  if (badPrice) return { reason: `Prices must be $0.50 to $10,000 (found "${badPrice.price}").` };

  const sizeLabel = (v: ShopifyVariant) => {
    if (!size) return null;
    const label = optionValueLabel(v.values[size.i]!, size.linked);
    return SIZE_OPTION.test(size.name) ? normalizeSize(label) : label;
  };
  const byColor = new Map<string, { color: string | null; variants: ShopifyVariant[] }>();
  for (const v of group.variants) {
    const c = color ? optionValueLabel(v.values[color.i]!, color.linked) : null;
    const key = c?.toLowerCase() ?? "";
    const entry = byColor.get(key) ?? { color: c, variants: [] };
    entry.variants.push(v);
    byColor.set(key, entry);
  }

  const notes = new Set<string>();
  const mainPhoto = p.images.find(isShopifyImage) ?? null;
  if ([...p.images, ...group.variants.map((v) => v.image)].some((u) => u && !isShopifyImage(u))) {
    notes.add("Photos that aren't on Shopify's image server are left out.");
  }
  const colors: ImportColor[] = [...byColor.values()].map((c) => {
    const own = c.variants.map((v) => v.image).find((u) => u && isShopifyImage(u));
    if (!own && mainPhoto && byColor.size > 1) {
      notes.add("Colors without their own photo use the main photo.");
    }
    return {
      color: c.color,
      colorHex: c.color ? colorHexFor(c.color) : null,
      photo: own ?? mainPhoto,
      sizes: c.variants.map((v) => ({
        label: sizeLabel(v),
        price: priceCents(v.price)!,
        inStock: stockFrom(v),
      })),
    };
  });

  if (colors.length > MAX_COLORS) {
    return { reason: `It has ${colors.length} colors; a shop item can have ${MAX_COLORS}.` };
  }
  for (const c of colors) {
    const what = c.color ? `${c.color}: ` : "";
    if (c.color && c.color.length > MAX_COLOR_NAME) {
      return { reason: `Color "${c.color}" is longer than ${MAX_COLOR_NAME} characters.` };
    }
    if (c.sizes.length > MAX_SIZES) {
      return { reason: `${what}${c.sizes.length} sizes; a shop item can have ${MAX_SIZES}.` };
    }
    const long = c.sizes.find((s) => (s.label?.length ?? 0) > MAX_SIZE_LABEL);
    if (long) {
      return { reason: `Size "${long.label}" is longer than ${MAX_SIZE_LABEL} characters.` };
    }
    const problem =
      !size && c.sizes.length > 1
        ? "Some variants repeat the same options."
        : sizesProblem(c.sizes);
    if (problem) return { reason: `${what}${problem}` };
  }
  if (color) {
    const problem = colorsProblem(colors.map((c) => ({ color: c.color!, sizes: c.sizes })));
    if (problem) return { reason: problem };
  }

  if (!colors.some((c) => c.photo)) notes.add("No photo; add one after importing.");
  if (group.variants.some((v) => v.inventoryTracker && Number.parseInt(v.inventoryQty, 10) < 0)) {
    notes.add("Oversold sizes (below 0 in Shopify) start at 0.");
  }
  if (colors.every((c) => c.sizes.every((s) => s.inStock === null))) {
    notes.add("Shopify doesn't track this stock, so it imports as unlimited.");
  }
  const text = htmlToText(p.bodyHtml);
  if (text.length > MAX_DESCRIPTION) {
    notes.add(`The description is shortened to ${MAX_DESCRIPTION} characters.`);
  }

  return {
    importKey: ["shopify", slug(p.handle), ...group.values.map(slug)].join(":").slice(0, 200),
    name,
    description: shorten(text, MAX_DESCRIPTION),
    taxCategory:
      /^apparel/i.test(p.category) || (size && SIZE_OPTION.test(size.name))
        ? "clothing"
        : "general",
    colors,
    status: p.status,
    notes: [...notes],
  };
}
