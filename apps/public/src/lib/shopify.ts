import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";

const getShopifyStoreFn = createServerFn({ method: "GET" }).handler(async () => {
  const { getShopifyStoreConfig } = await import("@bpf/shared/shopify.server");
  return getShopifyStoreConfig();
});

export const shopifyStoreQuery = queryOptions({
  queryKey: ["shopify-store"],
  queryFn: () => getShopifyStoreFn(),
  staleTime: 60_000,
});

export function useShopifyStore() {
  return useSuspenseQuery(shopifyStoreQuery);
}
