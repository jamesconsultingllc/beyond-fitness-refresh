import { queryOptions, useQuery } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import type { Product } from "./catalog-core";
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

export const catalogSearchQuery = (search: string) =>
  queryOptions({
    queryKey: ["catalog", "search", search],
    queryFn: () => searchCatalogFn({ data: search }),
    staleTime: 60_000,
    retry: 1,
  });

export function useCatalog(search = "") {
  return useQuery(search ? catalogSearchQuery(search) : catalogQuery);
}
