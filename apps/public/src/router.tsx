import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { catalogQuery } from "./lib/catalog";
import { routeTree } from "./routeTree.gen";

export const getRouter = () => {
  // One client per request: a module-level QueryClient leaks cached data between SSR requests.
  const queryClient = new QueryClient();

  const router = createRouter({
    routeTree,
    context: { queryClient },
    // Keep the server-rendered category menu and cards stable through hydration.
    // Only transfer the public catalog, never the entire request's query cache.
    dehydrate: () => ({
      catalog: queryClient.getQueryData(catalogQuery.queryKey),
      catalogUpdatedAt: queryClient.getQueryState(catalogQuery.queryKey)?.dataUpdatedAt,
    }),
    hydrate: ({ catalog, catalogUpdatedAt }) => {
      if (catalog)
        queryClient.setQueryData(
          catalogQuery.queryKey,
          catalog,
          catalogUpdatedAt === undefined ? undefined : { updatedAt: catalogUpdatedAt },
        );
    },
    scrollRestoration: true,
    // Lets Query own freshness; set caching defaults on the QueryClient, not the router.
    defaultPreloadStaleTime: 0,
  });

  return router;
};
