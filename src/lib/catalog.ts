import { queryOptions, useQuery } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import type { Product } from "./catalog-core";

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

/** The shop catalog (from Stripe). Prefetched by the shop route for server rendering. */
export const catalogQuery = queryOptions({
  queryKey: ["catalog"],
  queryFn: () => getCatalogFn(),
  staleTime: 60_000,
  retry: 1,
});

export function useCatalog() {
  return useQuery(catalogQuery);
}
