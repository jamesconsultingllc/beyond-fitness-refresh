import {
  createFileRoute,
  notFound,
  useRouter,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";
import {
  ProductDetailsContent,
  ProductPageFrame,
  ProductNotFound,
} from "../components/ProductDetails";
import { refreshCatalog } from "../lib/catalog";
import { defaultStyleProduct, groupByStyle, productRouteId } from "@bpf/shared/catalog-core";
import { shopFiltersSchema } from "@bpf/shared/shopify-core";
import { site } from "@bpf/shared/site";

export const Route = createFileRoute("/shop_/$productId")({
  validateSearch: shopFiltersSchema.extend({
    color: z.string().max(200).optional().catch(undefined),
  }),
  loader: {
    staleReloadMode: "blocking",
    handler: async ({ context, params }) => {
      const catalog = await refreshCatalog(context.queryClient);
      const style = groupByStyle(catalog).find(
        (entry) => productRouteId(entry.products[0]!) === params.productId,
      );
      if (!style) throw notFound();
      return { style, catalog };
    },
  },
  head: ({ loaderData, match }) => {
    const product = loaderData
      ? defaultStyleProduct(loaderData.style, match.search.color)
      : undefined;
    const title = `${product?.name ?? "Product unavailable"} | ${site.name}`;
    const description =
      product?.description.trim() ||
      (product ? `Shop ${product.name} from ${site.name}.` : "This product is unavailable.");
    const image = product?.image;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: image ? "summary_large_image" : "summary" },
        ...(image
          ? [
              { property: "og:image", content: image },
              { name: "twitter:image", content: image },
            ]
          : []),
        ...(!product ? [{ name: "robots", content: "noindex, nofollow" }] : []),
      ],
    };
  },
  component: ProductDetails,
  pendingComponent: ProductPending,
  notFoundComponent: ProductMissing,
  errorComponent: ProductError,
});

function ProductDetails() {
  const { style, catalog } = Route.useLoaderData();
  const { color, q, category, page } = Route.useSearch();
  return (
    <ProductDetailsContent
      loadedStyle={style}
      loadedCatalog={catalog}
      initialColor={color}
      shopSearch={{ q, category, page }}
    />
  );
}

function ProductPending() {
  const { q, category, page } = Route.useSearch();
  return (
    <ProductPageFrame shopSearch={{ q, category, page }}>
      <h1 tabIndex={-1} className="scroll-mt-24 text-4xl font-bold uppercase">
        Product details
      </h1>
      <p role="status" className="mt-4 text-muted-foreground">
        Loading product.
      </p>
    </ProductPageFrame>
  );
}

function ProductMissing() {
  const { q, category, page } = Route.useSearch();
  return <ProductNotFound shopSearch={{ q, category, page }} />;
}

function ProductError({ reset }: ErrorComponentProps) {
  const router = useRouter();
  const { q, category, page } = Route.useSearch();
  const [retrying, setRetrying] = useState(false);
  return (
    <ProductPageFrame shopSearch={{ q, category, page }}>
      <h1 tabIndex={-1} className="scroll-mt-24 text-4xl font-bold uppercase">
        Product couldn&apos;t load
      </h1>
      <p className="mt-4 text-muted-foreground">Please try again or return to the shop.</p>
      <button
        type="button"
        className="btn-copper mt-6"
        disabled={retrying}
        onClick={async () => {
          setRetrying(true);
          try {
            await router.invalidate({ sync: true });
            const match = router.state.matches.find((entry) => entry.routeId === Route.id);
            if (match?.status === "success" || match?.status === "notFound") reset();
          } catch {
            console.error("Product retry failed");
          } finally {
            setRetrying(false);
          }
        }}
      >
        Try again
      </button>
      <p role="status" className="mt-4 text-muted-foreground">
        {retrying ? "Loading product." : ""}
      </p>
    </ProductPageFrame>
  );
}
