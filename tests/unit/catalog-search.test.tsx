import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import type { z } from "zod";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  catalogQuery,
  catalogSearchQuery,
  refreshCatalog,
  useCatalog,
} from "../../apps/public/src/lib/catalog";
import { resolveLine } from "../../apps/public/src/lib/cart";
import {
  buildShopifyCatalog,
  shopifyCartInput,
  type ShopifyProduct,
} from "@bpf/shared/shopify-core";
import type { Product } from "@bpf/shared/catalog-core";

const mocks = vi.hoisted(() => ({ search: vi.fn(), catalog: vi.fn() }));
vi.mock("@bpf/shared/shopify.server", () => ({ getShopifyCatalog: mocks.search }));
vi.mock("@bpf/shared/catalog.server", () => ({ getCatalog: mocks.catalog }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    handler: (handler: () => Promise<Product[]>) => () => handler(),
    inputValidator: (schema: z.ZodType<string>) => ({
      handler:
        (handler: (context: { data: string }) => Promise<Product[]>) =>
        ({ data }: { data: unknown }) =>
          handler({ data: schema.parse(data) }),
    }),
  }),
}));

const tee: Product = { id: "tee", name: "Tee", description: "", price: 2500 };
const cap: Product = { id: "cap", name: "Cap", description: "", price: 1500 };

function pendingCatalog() {
  let resolve!: (products: Product[]) => void;
  const promise = new Promise<Product[]>((finish) => {
    resolve = finish;
  });
  return { promise, resolve };
}

function shopifyTee(
  updatedAt: string,
  colors: [string, number][],
  category: ShopifyProduct["category"],
) {
  return buildShopifyCatalog([
    {
      id: "gid://shopify/Product/1",
      title: "Tee",
      description: "",
      updatedAt,
      category,
      featuredImage: null,
      variants: {
        nodes: colors.map(([color, id]) => ({
          id: `gid://shopify/ProductVariant/${id}`,
          availableForSale: true,
          price: { amount: "25.00", currencyCode: "USD" },
          selectedOptions: [{ name: "Color", value: color }],
          image: null,
        })),
        pageInfo: { hasNextPage: false, endCursor: null },
      },
    },
  ]);
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe("Catalog search queries", () => {
  it("forces detail refresh through the server and updates the complete catalog cache", async () => {
    const client = new QueryClient();
    client.setQueryData(catalogQuery.queryKey, [tee]);
    mocks.catalog.mockResolvedValue([tee, cap]);
    expect(await refreshCatalog(client)).toEqual([tee, cap]);
    expect(mocks.catalog).toHaveBeenCalledWith({ fresh: true });
    expect(client.getQueryData(catalogQuery.queryKey)).toEqual([tee, cap]);
  });

  it("does not deduplicate a forced refresh into an older in-flight ordinary request", async () => {
    const client = new QueryClient();
    let finishOld: (products: Product[]) => void = () => {};
    mocks.catalog.mockImplementation((options?: { fresh: boolean }) =>
      options?.fresh
        ? Promise.resolve([{ ...tee, soldOut: true, price: 4200 }, cap])
        : new Promise<Product[]>((resolve) => {
            finishOld = resolve;
          }),
    );
    const oldRequest = client.fetchQuery(catalogQuery).catch(() => undefined);
    await waitFor(() => expect(mocks.catalog).toHaveBeenCalled());
    await refreshCatalog(client);
    finishOld([tee]);
    await oldRequest;
    expect(client.getQueryData(catalogQuery.queryKey)).toEqual([
      { ...tee, soldOut: true, price: 4200 },
      cap,
    ]);
  });

  it("refreshes cached search stock and prices without changing membership or ordering", async () => {
    const client = new QueryClient();
    const originalTime = Date.now() - 70_000;
    client.setQueryData(catalogSearchQuery("tee").queryKey, [tee], { updatedAt: originalTime });
    mocks.catalog.mockResolvedValue([cap, { ...tee, soldOut: true, price: 4200 }]);
    await refreshCatalog(client);
    expect(client.getQueryData(catalogSearchQuery("tee").queryKey)).toEqual([
      { ...tee, soldOut: true, price: 4200 },
    ]);
    expect(client.getQueryState(catalogSearchQuery("tee").queryKey)?.dataUpdatedAt).toBe(
      originalTime,
    );
  });

  it("preserves newer search revisions when an older full refresh arrives later", async () => {
    const client = new QueryClient();
    const searchKey = catalogSearchQuery("tee").queryKey;
    const olderCategory = { id: "gid://shopify/TaxonomyCategory/aa-1", name: "Shirts" };
    const newerCategory = { id: "gid://shopify/TaxonomyCategory/aa-2", name: "Hats" };
    const olderSearch = shopifyTee(
      "2026-01-01T00:00:00Z",
      [
        ["Red", 501],
        ["Green", 503],
      ],
      olderCategory,
    );
    const newerSearch = shopifyTee(
      "2026-01-03T00:00:00Z",
      [
        ["Blue", 502],
        ["Green", 504],
      ],
      newerCategory,
    );
    const olderCatalog = shopifyTee(
      "2026-01-02T00:00:00Z",
      [
        ["Red", 501],
        ["Green", 503],
      ],
      olderCategory,
    );
    client.setQueryData(searchKey, newerSearch);
    client.setQueryData(catalogSearchQuery("older").queryKey, olderSearch);
    mocks.catalog.mockResolvedValue([...olderCatalog, cap]);

    await refreshCatalog(client);

    expect(client.getQueryData(searchKey)).toEqual(newerSearch);
    expect(client.getQueryData(catalogSearchQuery("older").queryKey)).toEqual(newerSearch);
    const fullCatalog = client.getQueryData<Product[]>(catalogQuery.queryKey)!;
    expect(fullCatalog).toEqual([...newerSearch, cap]);
    const blue = newerSearch.find((product) => product.color === "Blue")!;
    const line = { productId: blue.id, priceId: blue.priceId!, quantity: 1 };
    expect(resolveLine(line, fullCatalog)).toMatchObject({ product: blue, soldOut: false });
    expect(shopifyCartInput([{ priceId: blue.priceId!, quantity: 1 }], fullCatalog)).toEqual({
      lines: [{ merchandiseId: blue.priceId, quantity: 1 }],
      buyerIdentity: { countryCode: "US" },
    });
  });

  it("merges a newer in-flight search into the full catalog after a stale refresh", async () => {
    const client = new QueryClient();
    const olderCatalog = shopifyTee(
      "2026-01-01T00:00:00Z",
      [
        ["Red", 501],
        ["Green", 503],
      ],
      null,
    );
    const newerSearch = shopifyTee(
      "2026-01-02T00:00:00Z",
      [
        ["Blue", 502],
        ["Green", 504],
      ],
      null,
    );
    mocks.catalog.mockResolvedValueOnce([...olderCatalog, cap]);
    await client.fetchQuery(catalogQuery);
    const pending = pendingCatalog();
    mocks.search.mockReturnValueOnce(pending.promise);
    const search = client.fetchQuery(catalogSearchQuery("tee"));
    await waitFor(() => expect(mocks.search).toHaveBeenCalledWith("tee"));
    mocks.catalog.mockResolvedValueOnce([...olderCatalog, cap]);
    await refreshCatalog(client);
    const updatedAt = client.getQueryState(catalogQuery.queryKey)?.dataUpdatedAt;
    pending.resolve(newerSearch);
    await expect(search).resolves.toEqual(newerSearch);

    const fullCatalog = client.getQueryData<Product[]>(catalogQuery.queryKey)!;
    expect(fullCatalog).toEqual([...newerSearch, cap]);
    expect(client.getQueryState(catalogQuery.queryKey)?.dataUpdatedAt).toBe(updatedAt);
    const blue = newerSearch.find((product) => product.color === "Blue")!;
    const line = { productId: blue.id, priceId: blue.priceId!, quantity: 1 };
    expect(resolveLine(line, fullCatalog)).toMatchObject({ product: blue, soldOut: false });
    expect(shopifyCartInput([{ priceId: blue.priceId!, quantity: 1 }], fullCatalog)).toEqual({
      lines: [{ merchandiseId: blue.priceId, quantity: 1 }],
      buyerIdentity: { countryCode: "US" },
    });
  });

  it("keeps newly published matches alongside a newer revision of a known style", async () => {
    const client = new QueryClient();
    const original = shopifyTee("2026-01-01T00:00:00Z", [["Red", 501]], null);
    const updated = shopifyTee("2026-01-02T00:00:00Z", [["Blue", 502]], null);
    mocks.catalog.mockResolvedValueOnce(original);
    await client.fetchQuery(catalogQuery);
    mocks.search.mockResolvedValueOnce([cap, ...updated]);

    await expect(client.fetchQuery(catalogSearchQuery("gear"))).resolves.toEqual([cap, ...updated]);
    expect(client.getQueryData(catalogQuery.queryKey)).toEqual(updated);
  });

  it("only drops search-only products after a fresh read, not an ordinary cached read", async () => {
    const client = new QueryClient();
    const search = catalogSearchQuery("gear");
    mocks.search.mockResolvedValueOnce([cap, tee]);
    await client.fetchQuery(search);
    mocks.catalog.mockResolvedValue([tee]);

    await client.fetchQuery(catalogQuery);
    expect(client.getQueryData(search.queryKey)).toEqual([cap, tee]);
    await refreshCatalog(client);
    expect(client.getQueryData(search.queryKey)).toEqual([tee]);
  });

  it.each([false, true])(
    "only prunes an in-flight search when the intervening full read was fresh (fresh=%s)",
    async (fresh) => {
      const client = new QueryClient();
      const { promise, resolve } = pendingCatalog();
      mocks.search.mockReturnValueOnce(promise);
      const search = client.fetchQuery(catalogSearchQuery("gear"));
      await waitFor(() => expect(mocks.search).toHaveBeenCalledWith("gear"));
      mocks.catalog.mockResolvedValueOnce([tee]);
      await (fresh ? refreshCatalog(client) : client.fetchQuery(catalogQuery));

      resolve([cap, tee]);
      await expect(search).resolves.toEqual(fresh ? [tee] : [cap, tee]);
    },
  );

  it.each([false, true])(
    "uses the verified membership even after a different cached read (match retained=%s)",
    async (retained) => {
      const client = new QueryClient();
      const original = shopifyTee("2026-01-01T00:00:00Z", [["Red", 501]], null);
      const updated = shopifyTee("2026-01-02T00:00:00Z", [["Blue", 502]], null);
      const pending = pendingCatalog();
      mocks.search.mockReturnValueOnce(pending.promise);
      const search = client.fetchQuery(catalogSearchQuery("gear"));
      await waitFor(() => expect(mocks.search).toHaveBeenCalledWith("gear"));
      mocks.catalog
        .mockResolvedValueOnce(retained ? [...original, cap] : original)
        .mockResolvedValueOnce(retained ? updated : [...updated, cap]);
      await refreshCatalog(client);
      await client.fetchQuery({ ...catalogQuery, staleTime: 0 });

      pending.resolve([cap, ...original]);
      await expect(search).resolves.toEqual(retained ? [cap, ...updated] : updated);
    },
  );

  it.each(["search resolves first", "catalog resolves first"])(
    "keeps the newest revision when the full catalog and search resolve concurrently (%s)",
    async (order) => {
      const client = new QueryClient();
      const olderCatalog = shopifyTee("2026-01-01T00:00:00Z", [["Red", 501]], null);
      const newerSearch = shopifyTee("2026-01-02T00:00:00Z", [["Blue", 502]], null);
      const pendingFull = pendingCatalog();
      const pendingSearch = pendingCatalog();
      mocks.catalog.mockReturnValueOnce(pendingFull.promise);
      mocks.search.mockReturnValueOnce(pendingSearch.promise);
      const catalog = client.fetchQuery(catalogQuery);
      const search = client.fetchQuery(catalogSearchQuery("tee"));
      await waitFor(() => {
        expect(mocks.catalog).toHaveBeenCalled();
        expect(mocks.search).toHaveBeenCalledWith("tee");
      });

      if (order === "search resolves first") {
        pendingSearch.resolve(newerSearch);
        pendingFull.resolve([...olderCatalog, cap]);
      } else {
        pendingFull.resolve([...olderCatalog, cap]);
        pendingSearch.resolve(newerSearch);
      }
      await Promise.all([catalog, search]);

      expect(client.getQueryData(catalogQuery.queryKey)).toEqual([...newerSearch, cap]);
    },
  );

  it("keeps an invalidated full catalog stale when a search supplies a newer revision", async () => {
    const client = new QueryClient();
    const olderCatalog = shopifyTee("2026-01-01T00:00:00Z", [["Red", 501]], null);
    const newerSearch = shopifyTee("2026-01-02T00:00:00Z", [["Blue", 502]], null);
    mocks.catalog.mockResolvedValueOnce([...olderCatalog, cap]);
    await client.fetchQuery(catalogQuery);
    await client.invalidateQueries({
      queryKey: catalogQuery.queryKey,
      exact: true,
      refetchType: "none",
    });
    mocks.search.mockResolvedValueOnce(newerSearch);

    await client.fetchQuery(catalogSearchQuery("tee"));

    expect(client.getQueryData(catalogQuery.queryKey)).toEqual([...newerSearch, cap]);
    expect(client.getQueryState(catalogQuery.queryKey)?.isInvalidated).toBe(true);
  });

  it("does not turn a failed full read into a success when a partial search completes", async () => {
    const client = new QueryClient();
    const original = shopifyTee("2026-01-01T00:00:00Z", [["Red", 501]], null);
    const updated = shopifyTee("2026-01-02T00:00:00Z", [["Blue", 502]], null);
    client.setQueryData(catalogQuery.queryKey, original);
    const error = new Error("Catalog unavailable");
    await expect(
      client.fetchQuery({
        ...catalogQuery,
        queryFn: () => Promise.reject(error),
        staleTime: 0,
        retry: false,
      }),
    ).rejects.toBe(error);
    mocks.search.mockResolvedValueOnce(updated);
    await client.fetchQuery(catalogSearchQuery("tee"));

    expect(client.getQueryState(catalogQuery.queryKey)).toMatchObject({
      status: "error",
      error,
      data: updated,
    });
  });

  it("removes deleted styles from cached searches on a full refresh", async () => {
    const client = new QueryClient();
    const cachedSearch = shopifyTee("2026-01-01T00:00:00Z", [["Red", 501]], null);
    const searchKey = catalogSearchQuery("tee").queryKey;
    client.setQueryData(searchKey, cachedSearch);
    mocks.catalog.mockResolvedValue([cap]);

    await refreshCatalog(client);

    expect(client.getQueryData(searchKey)).toEqual([]);
    expect(client.getQueryData(catalogQuery.queryKey)).toEqual([cap]);
  });

  it.each([false, true])(
    "allows an active search to finish during detail refresh (cached=%s)",
    async (cached) => {
      const client = new QueryClient();
      if (cached)
        client.setQueryData(catalogSearchQuery("tee").queryKey, [tee], {
          updatedAt: Date.now() - 70_000,
        });
      let finishSearch: (products: Product[]) => void = () => {
        throw new Error("Search has not started");
      };
      mocks.search.mockImplementation(
        () =>
          new Promise<Product[]>((resolve) => {
            finishSearch = resolve;
          }),
      );
      const search = client.fetchQuery(catalogSearchQuery("tee"));
      await waitFor(() => expect(mocks.search).toHaveBeenCalled());
      mocks.catalog.mockResolvedValue([{ ...tee, soldOut: true, price: 4200 }, cap]);
      await refreshCatalog(client);
      finishSearch([tee, cap]);
      await expect(search).resolves.toEqual([{ ...tee, soldOut: true, price: 4200 }, cap]);
      expect(client.getQueryState(catalogSearchQuery("tee").queryKey)?.status).toBe("success");
    },
  );

  it("isolates searches from the cart catalog and ignores a late earlier response", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(catalogQuery.queryKey, [tee, cap]);
    let finishTee: (products: Product[]) => void = () => {
      throw new Error("Search has not started");
    };
    mocks.search.mockImplementation((query: string) =>
      query === "tee"
        ? new Promise<Product[]>((resolve) => {
            finishTee = resolve;
          })
        : Promise.resolve([cap]),
    );
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const cart = renderHook(() => useCatalog(), { wrapper });
    const shop = renderHook(({ query }) => useCatalog(query), {
      initialProps: { query: "tee" },
      wrapper,
    });
    await waitFor(() => expect(mocks.search).toHaveBeenCalledWith("tee"));
    shop.rerender({ query: "cap" });
    await waitFor(() => expect(shop.result.current.data).toEqual([cap]));
    await act(async () => finishTee([tee]));
    await waitFor(() =>
      expect(client.getQueryData(catalogSearchQuery("tee").queryKey)).toEqual([tee]),
    );
    expect(shop.result.current.data).toEqual([cap]);
    expect(cart.result.current.data).toEqual([tee, cap]);
    expect(client.getQueryData(catalogQuery.queryKey)).toEqual([tee, cap]);
    shop.rerender({ query: "" });
    expect(shop.result.current.data).toEqual([tee, cap]);
  });

  it("validates the server-function boundary before accessing Shopify", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await expect(
      client.fetchQuery({ ...catalogSearchQuery("a".repeat(201)), retry: false }),
    ).rejects.toThrow();
    expect(mocks.search).not.toHaveBeenCalled();
    mocks.search.mockResolvedValue([]);
    await client.fetchQuery(catalogSearchQuery("  tee  "));
    expect(mocks.search).toHaveBeenCalledWith("tee");
  });

  it("reports upstream failures without logging search terms or upstream details", async () => {
    const client = new QueryClient();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.search.mockRejectedValue(new Error("Sensitive upstream detail"));
    try {
      await expect(
        client.fetchQuery({ ...catalogSearchQuery("personal search term"), retry: false }),
      ).rejects.toThrow("The shop couldn't search right now. Please try again in a moment.");
      expect(log).toHaveBeenCalledExactlyOnceWith("Shopify product search failed");
    } finally {
      log.mockRestore();
    }
  });
});
