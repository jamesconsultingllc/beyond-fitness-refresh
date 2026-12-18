import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createBrowserHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { catalogQuery, catalogSearchQuery, refreshCatalog, type Product } from "@/lib/catalog";
import { seedPages } from "@/lib/content-seeds";
import { routeTree } from "@/routeTree.gen";

// Exercise the real Shop and detail routes without loading the site's document shell.
vi.mock("@/routes/__root", async () => {
  const { createRootRoute } = await import("@tanstack/react-router");
  return { Route: createRootRoute() };
});
vi.mock("@/lib/cart", () => ({ useCart: () => ({ add: vi.fn(), setOpen: vi.fn() }) }));
vi.mock("@/lib/catalog", async (original) => ({
  ...(await original<typeof import("@/lib/catalog")>()),
  refreshCatalog: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.history.replaceState(null, "", "/");
});

it.each(["ready", "missing", "error"])(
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
      fireEvent.click(back());
      await waitFor(() => expect(screen.getByRole("radio", { name: "Shirts" })).toBeChecked());
      expect(screen.getByRole("searchbox")).toHaveValue("tee");
      expect(document.getElementById("products-heading")).toHaveFocus();
      expect(router.state.location.search).toEqual({ q: "tee", category: "aa-1" });
    } finally {
      history.destroy();
    }
  },
);
