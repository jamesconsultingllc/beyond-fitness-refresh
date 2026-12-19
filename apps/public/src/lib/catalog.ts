import { queryOptions, useQuery, type QueryClient } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import {
  reconcileCatalogRows,
  reconcileCatalogSnapshot,
  type Product,
} from "@bpf/shared/catalog-core";
import { shopifySearchSchema } from "@bpf/shared/shopify-core";

export type { Product, ProductVariant } from "@bpf/shared/catalog-core";

const getCatalogFn = createServerFn({ method: "GET" }).handler(async (): Promise<Product[]> => {
  const { getCatalog } = await import("@bpf/shared/catalog.server");
  try {
    return await getCatalog();
  } catch (error) {
    console.error("getCatalog failed", error);
    throw new Error("The shop is unavailable right now. Please try again in a moment.");
  }
});

const getFreshCatalogFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<Product[]> => {
    const { getCatalog } = await import("@bpf/shared/catalog.server");
    try {
      return await getCatalog({ fresh: true });
    } catch {
      console.error("Product catalog refresh failed");
      throw new Error("The product couldn't load right now. Please try again in a moment.");
    }
  },
);

const searchCatalogFn = createServerFn({ method: "GET" })
  .inputValidator(shopifySearchSchema)
  .handler(async ({ data }): Promise<Product[]> => {
    const { getShopifyCatalog } = await import("@bpf/shared/shopify.server");
    try {
      return await getShopifyCatalog(data);
    } catch {
      console.error("Shopify product search failed");
      throw new Error("The shop couldn't search right now. Please try again in a moment.");
    }
  });

// The identity and membership of the last forced refresh must survive ordinary cached reads.
const refreshes = new WeakMap<QueryClient, { catalog: Product[] } | null>();

function withCachedRevisions(client: QueryClient, catalog: Product[]): Product[] {
  const snapshots = client
    .getQueriesData<Product[]>({ queryKey: ["catalog", "search"] })
    .flatMap(([, rows]) => (rows ? [rows] : []));
  const full = client.getQueryData<Product[]>(catalogQuery.queryKey);
  if (full && full !== catalog) snapshots.unshift(full);
  return reconcileCatalogSnapshot(catalog, snapshots);
}

/** A full read and search can both finish before either result is committed to the cache. */
function observeCatalog(client: QueryClient) {
  const refresh = refreshes.get(client);
  if (refresh !== undefined) return refresh;
  refreshes.set(client, null);
  const cache = client.getQueryCache();
  cache.subscribe((event) => {
    if (event.type !== "updated" || event.action.type !== "success") return;
    const key = event.query.queryKey;
    if (key[0] !== "catalog" || (key.length !== 1 && key[1] !== "search")) return;
    const full = cache.find<Product[]>({ queryKey: catalogQuery.queryKey });
    if (!full?.state.data) return;
    const current = withCachedRevisions(client, full.state.data);
    // A partial update is not a successful full fetch. Preserve errors, freshness and invalidation.
    if (current !== full.state.data) full.setState({ data: current });
  });
  return null;
}

/** The Shopify catalog. Prefetched by the shop route for server rendering. */
export const catalogQuery = queryOptions({
  queryKey: ["catalog"],
  queryFn: async ({ client, signal }) => {
    observeCatalog(client);
    const catalog = await getCatalogFn();
    return signal.aborted ? catalog : withCachedRevisions(client, catalog);
  },
  staleTime: 60_000,
  retry: 1,
});

/** Only an explicit fresh catalog can confirm that a search match was removed. */
export async function seedCatalog(client: QueryClient, catalog: Product[]) {
  await client.cancelQueries({ queryKey: catalogQuery.queryKey, exact: true });
  observeCatalog(client);
  const current = withCachedRevisions(client, catalog);
  refreshes.set(client, { catalog: current });
  client.setQueryData(catalogQuery.queryKey, current);
  for (const query of client.getQueryCache().findAll({ queryKey: ["catalog", "search"] })) {
    const previous = client.getQueryData<Product[]>(query.queryKey);
    if (previous) query.setState({ data: reconcileCatalogRows(previous, current) });
  }
  return current;
}

const refreshing = new WeakMap<QueryClient, Promise<Product[]>>();

/** Separate from query fetch deduplication: an ordinary in-flight read may be cached upstream. */
export function refreshCatalog(client: QueryClient): Promise<Product[]> {
  const pending = refreshing.get(client);
  if (pending) return pending;
  const request = (async () => {
    const catalog = await getFreshCatalogFn();
    return seedCatalog(client, catalog);
  })().finally(() => refreshing.delete(client));
  refreshing.set(client, request);
  return request;
}

export const catalogSearchQuery = (search: string) =>
  queryOptions({
    queryKey: ["catalog", "search", search],
    queryFn: async ({ client }) => {
      const before = observeCatalog(client);
      const products = await searchCatalogFn({ data: search });
      const refresh = refreshes.get(client);
      if (refresh && refresh !== before)
        return reconcileCatalogRows(products, withCachedRevisions(client, refresh.catalog));
      const full = client.getQueryData(catalogQuery.queryKey);
      return full ? reconcileCatalogRows(products, full, "cached") : products;
    },
    staleTime: 60_000,
    retry: 1,
  });

export function useCatalog(search = "") {
  return useQuery(search ? catalogSearchQuery(search) : catalogQuery);
}
