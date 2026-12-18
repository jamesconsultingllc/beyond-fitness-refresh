import { queryOptions, useQuery, type QueryClient } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { reconcileCatalogRows, type Product } from "./catalog-core";
import { shopifySearchSchema } from "./shopify-core";

export type { Product, ProductVariant } from "./catalog-core";

const getCatalogFn = createServerFn({ method: "GET" }).handler(async (): Promise<Product[]> => {
  const { getCatalog } = await import("./catalog.server");
  try {
    return await getCatalog();
  } catch (error) {
    console.error("getCatalog failed", error);
    throw new Error("The shop is unavailable right now. Please try again in a moment.");
  }
});

const getFreshCatalogFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<Product[]> => {
    const { getCatalog } = await import("./catalog.server");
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
    const { getShopifyCatalog } = await import("./shopify.server");
    try {
      return await getShopifyCatalog(data);
    } catch {
      console.error("Shopify product search failed");
      throw new Error("The shop couldn't search right now. Please try again in a moment.");
    }
  });

/** The Shopify catalog. Prefetched by the shop route for server rendering. */
export const catalogQuery = queryOptions({
  queryKey: ["catalog"],
  queryFn: () => getCatalogFn(),
  staleTime: 60_000,
  retry: 1,
});

const verifiedCatalogs = new WeakMap<QueryClient, Product[]>();

export async function seedCatalog(client: QueryClient, catalog: Product[]) {
  await client.cancelQueries({ queryKey: catalogQuery.queryKey, exact: true });
  verifiedCatalogs.set(client, catalog);
  client.setQueryData(catalogQuery.queryKey, catalog);
  for (const query of client.getQueryCache().findAll({ queryKey: ["catalog", "search"] })) {
    const previous = client.getQueryData<Product[]>(query.queryKey);
    if (!previous) continue;
    const { dataUpdatedAt, isInvalidated } = query.state;
    client.setQueryData(query.queryKey, reconcileCatalogRows(previous, catalog), {
      updatedAt: dataUpdatedAt,
    });
    if (isInvalidated)
      void client.invalidateQueries({
        queryKey: query.queryKey,
        exact: true,
        refetchType: "none",
      });
  }
}

const refreshing = new WeakMap<QueryClient, Promise<Product[]>>();

/** Separate from query fetch deduplication: an ordinary in-flight read may be cached upstream. */
export function refreshCatalog(client: QueryClient): Promise<Product[]> {
  const pending = refreshing.get(client);
  if (pending) return pending;
  const request = (async () => {
    const catalog = await getFreshCatalogFn();
    await seedCatalog(client, catalog);
    return catalog;
  })().finally(() => refreshing.delete(client));
  refreshing.set(client, request);
  return request;
}

export const catalogSearchQuery = (search: string) =>
  queryOptions({
    queryKey: ["catalog", "search", search],
    queryFn: async ({ client }) => {
      const before = verifiedCatalogs.get(client);
      const products = await searchCatalogFn({ data: search });
      const current = verifiedCatalogs.get(client);
      return current && current !== before ? reconcileCatalogRows(products, current) : products;
    },
    staleTime: 60_000,
    retry: 1,
  });

export function useCatalog(search = "") {
  return useQuery(search ? catalogSearchQuery(search) : catalogQuery);
}
