import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import type { z } from "zod";
import { afterEach, describe, expect, it, vi } from "vitest";
import { catalogQuery, catalogSearchQuery, refreshCatalog, useCatalog } from "@/lib/catalog";
import type { Product } from "@/lib/catalog-core";

const mocks = vi.hoisted(() => ({ search: vi.fn(), catalog: vi.fn() }));
vi.mock("@/lib/shopify.server", () => ({ getShopifyCatalog: mocks.search }));
vi.mock("@/lib/catalog.server", () => ({ getCatalog: mocks.catalog }));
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
