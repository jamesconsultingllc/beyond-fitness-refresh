import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { StyleCard } from "./ShopProducts";
import { seedCatalog, useCatalog } from "../lib/catalog";
import { groupByStyle, type Product, type ShopStyle } from "@bpf/shared/catalog-core";
import type { ShopFilters } from "@bpf/shared/shopify-core";

export function ProductPageFrame({
  children,
  shopSearch = {},
}: {
  children: ReactNode;
  shopSearch?: ShopFilters | undefined;
}) {
  const page = useRef<HTMLDivElement>(null);
  useEffect(() => {
    page.current?.querySelector("h1")?.focus();
  }, []);
  return (
    <div ref={page} className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
      <Link
        to="/shop"
        search={shopSearch}
        hash="products-heading"
        activeOptions={{ exact: true }}
        className="mb-8 inline-flex min-h-11 items-center rounded font-semibold underline underline-offset-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Back to shop
      </Link>
      {children}
    </div>
  );
}

export function ProductDetailsContent({
  loadedStyle,
  loadedCatalog,
  initialColor,
  shopSearch,
}: {
  loadedStyle: ShopStyle;
  loadedCatalog: Product[];
  initialColor?: string | undefined;
  shopSearch?: ShopFilters | undefined;
}) {
  const client = useQueryClient();
  const [seededCatalog, setSeededCatalog] = useState<Product[] | null>(null);
  const { data, isError } = useCatalog();
  useEffect(() => {
    let active = true;
    void seedCatalog(client, loadedCatalog).then(() => {
      if (active) setSeededCatalog(loadedCatalog);
    });
    return () => {
      active = false;
    };
  }, [client, loadedCatalog]);
  const ready = seededCatalog === loadedCatalog;
  if (ready && isError) throw new Error("The product couldn't refresh. Please try again.");
  const style =
    ready && data ? groupByStyle(data).find((entry) => entry.key === loadedStyle.key) : loadedStyle;
  if (!style) return <ProductNotFound shopSearch={shopSearch} />;
  return (
    <ProductPageFrame key={style.key} shopSearch={shopSearch}>
      <StyleCard
        key={`${style.key}-${initialColor ?? ""}`}
        style={style}
        detail
        initialColor={initialColor}
      />
    </ProductPageFrame>
  );
}

export function ProductNotFound({ shopSearch }: { shopSearch?: ShopFilters | undefined }) {
  return (
    <ProductPageFrame shopSearch={shopSearch}>
      <h1 tabIndex={-1} className="scroll-mt-24 text-4xl font-bold uppercase">
        Product unavailable
      </h1>
      <p className="mt-4 text-muted-foreground">
        This product is no longer available. Browse the shop for current gear.
      </p>
    </ProductPageFrame>
  );
}
