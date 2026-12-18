import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ContentRenderer } from "@/components/content/ContentRenderer";
import { Products } from "@/components/ShopProducts";
import { pageQueryOptions } from "@/lib/content.functions";
import { loadPage, contentHeadForLoader } from "@/lib/page-route";
import { catalogQuery } from "@/lib/catalog";
import { z } from "zod";
import { shopifySearchSchema } from "@/lib/shopify-core";

export const Route = createFileRoute("/shop")({
  validateSearch: z.object({ q: shopifySearchSchema.optional().catch(undefined) }),
  loader: async ({ context }) => {
    await context.queryClient.prefetchQuery(catalogQuery);
    return loadPage(context.queryClient, "/shop");
  },
  head: ({ loaderData }) => contentHeadForLoader(loaderData),
  component: Shop,
});

function Shop() {
  const { q = "" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const productsHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (window.location.hash === "#products-heading") productsHeading.current?.focus();
  }, []);
  const { data } = useSuspenseQuery(pageQueryOptions("/shop"));
  if (!data) return null;
  return (
    <ContentRenderer
      content={data.content}
      commerce={
        <section
          className="mx-auto max-w-7xl px-4 py-20 sm:px-6"
          aria-labelledby="products-heading"
        >
          <h2
            ref={productsHeading}
            id="products-heading"
            tabIndex={-1}
            className="sr-only scroll-mt-24"
          >
            Products
          </h2>
          <Products
            initialSearch={q}
            onSearch={(query) => {
              void navigate({
                search: query ? { q: query } : {},
                replace: true,
                resetScroll: false,
              });
            }}
          />
        </section>
      }
    />
  );
}
