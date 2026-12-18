import { z } from "zod";
import { readSecret, readVariable } from "./env.server";
import { shopifyConfig } from "./site";
import {
  buildShopifyCatalog,
  shopifyCatalogPageSchema,
  shopifyVariantPageSchema,
  shopifyCartSchema,
  shopifyCartInput,
  shopifyCheckoutUrl,
  resolveShopifyStoreConfig,
  shopifySearchSchema,
} from "./shopify-core";
import { reconcileCatalogRows, type Product } from "./catalog-core";

const VARIANT_FIELDS = `
  id availableForSale price { amount currencyCode }
  compareAtPrice { amount currencyCode }
  selectedOptions { name value } image { url }
`;
const PRODUCT_FIELDS = `
  id title description updatedAt featuredImage { url }
  category { id name }
  options {
    name
    optionValues { name swatch { color } }
  }
  variants(first: 250) {
    nodes { ${VARIANT_FIELDS} }
    pageInfo { hasNextPage endCursor }
  }
`;
const CATALOG_QUERY = `
  query Catalog($cursor: String, $country: CountryCode!) @inContext(country: $country) {
    products(first: 100, after: $cursor, sortKey: TITLE) {
      nodes {
        ${PRODUCT_FIELDS}
      }
      pageInfo { hasNextPage endCursor }
    }
  }
`;
const SEARCH_QUERY = `
  query ProductSearch($query: String!, $cursor: String, $country: CountryCode!) @inContext(country: $country) {
    products: search(first: 100, after: $cursor, query: $query, types: [PRODUCT], sortKey: RELEVANCE, unavailableProducts: SHOW) {
      nodes { ... on Product { ${PRODUCT_FIELDS} } }
      pageInfo { hasNextPage endCursor }
    }
  }
`;
const VARIANTS_QUERY = `
  query Variants($id: ID!, $cursor: String!, $country: CountryCode!) @inContext(country: $country) {
    node(id: $id) {
      ... on Product {
        variants(first: 250, after: $cursor) {
          nodes { ${VARIANT_FIELDS} }
          pageInfo { hasNextPage endCursor }
        }
      }
    }
  }
`;
const CREATE_CART = `
  mutation Checkout($input: CartInput!) {
    cartCreate(input: $input) {
      cart {
        checkoutUrl
        lines(first: 100) {
          nodes { quantity merchandise { ... on ProductVariant { id } } }
          pageInfo { hasNextPage }
        }
      }
      userErrors { code message }
      warnings { code message }
    }
  }
`;

export type StorefrontRequest = <T>(
  query: string,
  variables: Record<string, unknown>,
  schema: z.ZodType<T>,
) => Promise<T>;

export function getShopifyStoreConfig() {
  return resolveShopifyStoreConfig(readVariable("SHOPIFY_STORE_DOMAIN"));
}

/** Storefront token only. Never use an Admin API token or expose tokens through VITE_* variables. */
export const requestStorefront: StorefrontRequest = async (query, variables, schema) => {
  const token = readSecret("SHOPIFY_STOREFRONT_ACCESS_TOKEN");
  if (!token) throw new Error("SHOPIFY_STOREFRONT_ACCESS_TOKEN is not configured");
  const config = getShopifyStoreConfig();
  let response: Response;
  try {
    response = await fetch(`https://${config.storeDomain}/api/${config.apiVersion}/graphql.json`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "X-Shopify-Storefront-Access-Token": token,
      },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(15_000),
      // Workers rejects "error"; manual redirects fail the HTTP status check below.
      redirect: "manual",
    });
  } catch {
    throw new Error("The Shopify Storefront request failed.");
  }
  if (!response.ok) throw new Error(`Shopify Storefront HTTP ${response.status}`);
  const envelope = z
    .object({
      data: z.unknown().optional(),
      errors: z.array(z.unknown()).optional(),
    })
    .parse(await response.json());
  if (envelope.errors?.length) throw new Error("Shopify Storefront returned GraphQL errors.");
  const parsed = schema.safeParse(envelope.data);
  if (!parsed.success) throw new Error("Shopify Storefront returned an invalid response.");
  return parsed.data;
};

function nextCursor(info: { hasNextPage: boolean; endCursor: string | null }, seen: Set<string>) {
  if (!info.hasNextPage) return null;
  if (!info.endCursor || seen.has(info.endCursor))
    throw new Error("Shopify returned invalid pagination.");
  seen.add(info.endCursor);
  return info.endCursor;
}

export async function loadShopifyCatalog(
  request: StorefrontRequest = requestStorefront,
  search?: string,
): Promise<Product[]> {
  const query = search === undefined ? undefined : shopifySearchSchema.parse(search);
  const products = [];
  const seen = new Set<string>();
  let cursor: string | null = null;
  do {
    const page = await request(
      query === undefined ? CATALOG_QUERY : SEARCH_QUERY,
      { cursor, country: shopifyConfig.country, ...(query === undefined ? {} : { query }) },
      shopifyCatalogPageSchema,
    );
    for (const product of page.products.nodes) {
      const variantCursors = new Set<string>();
      let variantCursor = nextCursor(product.variants.pageInfo, variantCursors);
      while (variantCursor) {
        const more = await request(
          VARIANTS_QUERY,
          {
            id: product.id,
            cursor: variantCursor,
            country: shopifyConfig.country,
          },
          shopifyVariantPageSchema,
        );
        product.variants.nodes.push(...more.node.variants.nodes);
        variantCursor = nextCursor(more.node.variants.pageInfo, variantCursors);
      }
      products.push(product);
    }
    cursor = nextCursor(page.products.pageInfo, seen);
  } while (cursor);
  return buildShopifyCatalog(products);
}

type CachedCatalog = {
  domain: string;
  token: string;
  at: number;
  generation: number;
  catalog: Product[];
};
let cached: CachedCatalog | undefined;
const cachedSearches = new Map<string, CachedCatalog>();
let generation = 0;

export async function getShopifyCatalog(
  search?: string,
  { fresh = false } = {},
): Promise<Product[]> {
  const query = search === undefined ? undefined : shopifySearchSchema.parse(search);
  const token = readSecret("SHOPIFY_STOREFRONT_ACCESS_TOKEN");
  if (!token) throw new Error("SHOPIFY_STOREFRONT_ACCESS_TOKEN is not configured");
  const { storeDomain } = getShopifyStoreConfig();
  const entry = query === undefined ? cached : cachedSearches.get(query);
  if (
    !fresh &&
    entry?.domain === storeDomain &&
    entry.token === token &&
    Date.now() - entry.at < 60_000
  )
    return entry.catalog;
  const started = ++generation;
  let catalog = await loadShopifyCatalog(requestStorefront, query);
  const newerFull =
    cached?.domain === storeDomain && cached.token === token && cached.generation > started
      ? cached
      : undefined;
  if (newerFull)
    catalog =
      query === undefined ? newerFull.catalog : reconcileCatalogRows(catalog, newerFull.catalog);
  const next = {
    domain: storeDomain,
    token,
    at: Date.now(),
    // Stock reconciliation must not advance a search's own membership ordering.
    generation: query === undefined ? (newerFull?.generation ?? started) : started,
    catalog,
  };
  if (query === undefined) {
    if (!newerFull) cached = next;
    for (const [search, entry] of cachedSearches) {
      if (
        entry.domain === storeDomain &&
        entry.token === token &&
        entry.generation < next.generation
      )
        cachedSearches.set(search, {
          ...entry,
          catalog: reconcileCatalogRows(entry.catalog, catalog),
        });
    }
  } else {
    const newerSearch = cachedSearches.get(query);
    if (
      newerSearch?.domain === storeDomain &&
      newerSearch.token === token &&
      newerSearch.generation > next.generation
    )
      return newerSearch.catalog;
    cachedSearches.delete(query);
    if (cachedSearches.size >= 20) cachedSearches.delete(cachedSearches.keys().next().value!);
    cachedSearches.set(query, next);
  }
  return catalog;
}

export async function createShopifyCheckout(
  input: unknown,
  catalog: Product[],
  request: StorefrontRequest = requestStorefront,
) {
  const cartInput = shopifyCartInput(input, catalog);
  const result = await request(CREATE_CART, { input: cartInput }, shopifyCartSchema);
  return { url: shopifyCheckoutUrl(result, cartInput.lines, getShopifyStoreConfig()) };
}
