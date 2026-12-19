import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createBrowserHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  catalogQuery,
  catalogSearchQuery,
  refreshCatalog,
  type Product,
} from "../../apps/public/src/lib/catalog";
import { seedPages } from "@bpf/content/content-seeds";
import { routeTree } from "../../apps/public/src/routeTree.gen";
import { getRouter } from "../../apps/public/src/router";

// Exercise the real Shop and detail routes without loading the site's document shell.
vi.mock("../../apps/public/src/routes/__root", async () => {
  const { createRootRoute } = await import("@tanstack/react-router");
  return { Route: createRootRoute() };
});
vi.mock("../../apps/public/src/lib/cart", () => ({
  useCart: () => ({ add: vi.fn(), setOpen: vi.fn() }),
}));
vi.mock("../../apps/public/src/lib/catalog", async (original) => ({
  ...(await original<typeof import("../../apps/public/src/lib/catalog")>()),
  refreshCatalog: vi.fn(),
}));

const scrollTargets: Element[] = [];

beforeEach(() => {
  scrollTargets.length = 0;
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
    configurable: true,
    value: function (this: Element) {
      scrollTargets.push(this);
    },
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.history.replaceState(null, "", "/");
});

it("hydrates only the public catalog before rendering the Shop menu", async () => {
  const server = getRouter();
  const browser = getRouter();
  const catalog = [
    {
      id: "tee",
      name: "Tee",
      description: "",
      price: 2500,
      category: { id: "gid://shopify/TaxonomyCategory/aa-1", name: "Shirts" },
    },
    {
      id: "hat",
      name: "Hat",
      description: "",
      price: 1500,
      category: { id: "gid://shopify/TaxonomyCategory/aa-2", name: "Hats" },
    },
  ];
  const catalogUpdatedAt = Date.now() - 65_000;
  server.options.context.queryClient.setQueryData(catalogQuery.queryKey, catalog, {
    updatedAt: catalogUpdatedAt,
  });
  server.options.context.queryClient.setQueryData(["admin"], { draft: true });
  const snapshot = await server.options.dehydrate!();
  expect(snapshot).toEqual({ catalog, catalogUpdatedAt });
  await browser.options.hydrate!(snapshot);
  expect(browser.options.context.queryClient.getQueryData(catalogQuery.queryKey)).toEqual(catalog);
  expect(
    browser.options.context.queryClient.getQueryState(catalogQuery.queryKey)?.dataUpdatedAt,
  ).toBe(catalogUpdatedAt);
});

it.each(["pending", "ready", "missing", "error"])(
  "preserves both filters through %s details and Back to shop",
  async (state) => {
    const tee: Product = {
      id: "gid://shopify/Product/123",
      name: "Tee",
      description: "",
      color: "Red",
      price: 2500,
      priceId: "red",
      category: { id: "gid://shopify/TaxonomyCategory/aa-1", name: "Shirts" },
    };
    const catalog = [
      tee,
      {
        ...tee,
        id: "gid://shopify/Product/456",
        name: "Cap",
        category: { id: "gid://shopify/TaxonomyCategory/aa-2", name: "Hats" },
      },
    ];
    const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    queryClient.setQueryData(catalogQuery.queryKey, catalog);
    queryClient.setQueryData(catalogSearchQuery("tee").queryKey, [tee]);
    queryClient.setQueryData(["published-page", "/shop"], {
      content: seedPages["shop"],
      version: 1,
    });
    window.history.replaceState(null, "", "/shop?q=tee&category=aa-1");
    const history = createBrowserHistory();
    const router = createRouter({
      routeTree,
      history,
      context: { queryClient },
      defaultPendingMs: 0,
      defaultPendingMinMs: 0,
    });
    let finish: () => void;
    vi.mocked(refreshCatalog).mockImplementationOnce(
      () =>
        new Promise((resolve, reject) => {
          finish = () =>
            state === "error"
              ? reject(new Error("Catalog unavailable"))
              : resolve(state === "missing" ? [] : catalog);
        }),
    );
    try {
      await router.load();
      render(
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
        </QueryClientProvider>,
      );
      const card = await screen.findByRole("article");
      const links = card.querySelectorAll("a");
      expect(links).toHaveLength(2);
      for (const link of links) {
        expect(link.pathname).toBe("/shop/123");
        expect(Object.fromEntries(new URL(link.href).searchParams)).toEqual({
          color: "Red",
          q: "tee",
          category: "aa-1",
        });
      }
      fireEvent.click(links[0]!);
      await screen.findByText("Loading product.");
      const back = () => screen.getByRole("link", { name: "Back to shop" });
      expect(back()).toHaveAttribute("href", "/shop?q=tee&category=aa-1#products-heading");
      if (state !== "pending") {
        await act(async () => finish());
        await screen.findByRole("heading", {
          name:
            state === "ready"
              ? "Tee"
              : state === "missing"
                ? "Product unavailable"
                : "Product couldn't load",
          level: 1,
        });
      }
      fireEvent.click(back());
      await waitFor(() => expect(screen.getByRole("radio", { name: "Shirts" })).toBeChecked());
      if (state === "pending") await act(async () => finish());
      expect(screen.getByRole("searchbox")).toHaveValue("tee");
      expect(document.getElementById("products-heading")).toHaveFocus();
      expect(scrollTargets).toContain(document.getElementById("products-heading"));
      expect(router.state.location.search).toEqual({ q: "tee", category: "aa-1" });
      fireEvent.click(screen.getByRole("radio", { name: "Hats" }));
      await waitFor(() => expect(screen.getByRole("radio", { name: "Hats" })).toBeChecked());
      expect(router.state.location.search).toEqual({ q: "tee", category: "aa-2" });
      expect(screen.queryByRole("article")).toBeNull();
    } finally {
      history.destroy();
    }
  },
);
