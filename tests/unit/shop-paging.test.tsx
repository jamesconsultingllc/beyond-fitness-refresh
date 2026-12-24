import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Products } from "../../apps/public/src/components/ShopProducts";
import type { Product } from "@bpf/shared/catalog-core";
import { shopFiltersSchema } from "@bpf/shared/shopify-core";

const mocks = vi.hoisted(() => ({
  catalog: [] as Product[],
  searches: {} as Record<string, Product[]>,
}));
vi.mock("../../apps/public/src/lib/catalog", () => ({
  useCatalog: (search = "") => ({
    data: search ? (mocks.searches[search] ?? []) : mocks.catalog,
    isPending: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
}));
vi.mock("../../apps/public/src/lib/cart", () => ({
  useCart: () => ({ add: vi.fn(), setOpen: vi.fn() }),
}));

const tops = { id: "gid://shopify/TaxonomyCategory/aa-1", name: "Tops" };
const hats = { id: "gid://shopify/TaxonomyCategory/aa-2", name: "Hats" };
const gear = (count: number, name = "Gear", category = tops): Product[] =>
  Array.from({ length: count }, (_, index) => ({
    id: `${name}-${index + 1}`,
    name: `${name} ${index + 1}`,
    description: "Made-up test product",
    price: 1000,
    priceId: `${name}-price-${index + 1}`,
    category,
  }));

const scrollIntoView = vi.fn();
beforeEach(() => {
  mocks.catalog = gear(40);
  mocks.searches = {};
  Element.prototype.scrollIntoView = scrollIntoView;
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

async function renderShop(url = "/shop") {
  const root = createRootRoute();
  const shop = createRoute({
    getParentRoute: () => root,
    path: "/shop",
    validateSearch: shopFiltersSchema,
    component: function Shop() {
      const navigate = shop.useNavigate();
      return (
        <Products
          filters={shop.useSearch()}
          onSearch={(search) => void navigate({ search, replace: true, resetScroll: false })}
        />
      );
    },
  });
  const product = createRoute({ getParentRoute: () => root, path: "/shop/$productId" });
  const router = createRouter({
    routeTree: root.addChildren([shop, product]),
    history: createMemoryHistory({ initialEntries: [url] }),
  });
  render(<RouterProvider router={router} />);
  await waitFor(() => expect(document.querySelector("input[type=search]")).not.toBeNull());
  return router;
}

// Plain selectors: role queries across a whole grid of cards are very slow in jsdom.
const cards = () => [...document.querySelectorAll("article h3")].map((h) => h.textContent);
const cardHref = (name: string) =>
  [...document.querySelectorAll("article h3 a")]
    .find((item) => item.textContent === name)!
    .getAttribute("href")!;
const status = () => screen.getAllByRole("status")[0]!;
const pager = () => screen.getByRole("navigation", { name: "Product pages" });
const link = (name: string) => within(pager()).getByRole("link", { name });
const follow = async (name: string) => {
  await act(async () => {
    fireEvent.click(link(name), { button: 0 });
  });
};

describe("Shop paging controls", () => {
  it("shows the first twelve styles with real page links", async () => {
    await renderShop();
    expect(cards()).toHaveLength(12);
    expect(status()).toHaveTextContent("Showing 1 to 12 of 40 products available to browse.");
    expect(link("Page 1")).toHaveAttribute("aria-current", "page");
    expect(link("Page 2")).toHaveAttribute("href", "/shop?page=2");
    expect(link("Page 2")).not.toHaveAttribute("aria-current");
    expect(link("Next page")).toHaveAttribute("href", "/shop?page=2");
    const previous = link("Previous page");
    expect(previous).toHaveAttribute("aria-disabled", "true");
    expect(previous).not.toHaveAttribute("href");
    expect(previous).not.toHaveAttribute("tabindex");
  });

  it("has no page links when everything fits, and keeps the status wording", async () => {
    mocks.catalog = gear(12);
    await renderShop("/shop?page=3");
    expect(screen.queryByRole("navigation", { name: "Product pages" })).toBeNull();
    expect(cards()).toHaveLength(12);
    expect(status()).toHaveTextContent("12 products available to browse.");
    expect(status()).not.toHaveTextContent("Showing");
  });

  it("changes page, keeps history, and moves focus and scroll to the list", async () => {
    const router = await renderShop();
    await follow("Page 2");
    expect(router.state.location.search).toEqual({ page: 2 });
    expect(cards()[0]).toBe("Gear 13");
    expect(status()).toHaveTextContent("Showing 13 to 24 of 40 products available to browse.");
    expect(link("Page 2")).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("heading", { name: "Shop products" })).toHaveFocus();
    expect(scrollIntoView).toHaveBeenLastCalledWith({ behavior: "smooth", block: "start" });
    await follow("Page 1");
    expect(router.state.location.href).toBe("/shop");
    await act(async () => router.history.back());
    expect(router.state.location.href).toBe("/shop?page=2");
    expect(cards()[0]).toBe("Gear 13");
  });

  it("does not take focus on Back or Forward", async () => {
    const router = await renderShop();
    await follow("Next page");
    screen.getByRole("searchbox").focus();
    scrollIntoView.mockClear();
    await act(async () => router.history.back());
    expect(screen.getByRole("searchbox")).toHaveFocus();
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("scrolls without animation when reduced motion is set", async () => {
    vi.spyOn(window, "matchMedia").mockImplementation(
      (query) => ({ matches: query === "(prefers-reduced-motion: reduce)" }) as MediaQueryList,
    );
    await renderShop();
    await follow("Next page");
    expect(scrollIntoView).toHaveBeenLastCalledWith({ behavior: "instant", block: "start" });
  });

  it.each([{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { button: 1 }])(
    "leaves a new-tab click to the browser (%o)",
    async (init) => {
      const router = await renderShop();
      // Runs after the page's own handlers; jsdom can't follow the link itself.
      document.addEventListener("click", (event) => event.preventDefault(), { once: true });
      await act(async () => {
        fireEvent.click(link("Page 2"), init);
      });
      expect(router.state.location.href).toBe("/shop");
      expect(scrollIntoView).not.toHaveBeenCalled();
    },
  );

  it.each(["0", "-1", "abc", "1.5"])("treats page=%s as page 1", async (page) => {
    await renderShop(`/shop?page=${page}`);
    expect(cards()[0]).toBe("Gear 1");
    expect(link("Page 1")).toHaveAttribute("aria-current", "page");
  });

  it("shows the last page for a page past the end", async () => {
    const router = await renderShop("/shop?page=99");
    expect(cards()).toEqual(["Gear 37", "Gear 38", "Gear 39", "Gear 40"]);
    expect(status()).toHaveTextContent("Showing 37 to 40 of 40 products available to browse.");
    expect(link("Page 4")).toHaveAttribute("aria-current", "page");
    expect(link("Next page")).toHaveAttribute("aria-disabled", "true");
    expect(cardHref("Gear 37")).toContain("page=4");
    await follow("Previous page");
    expect(router.state.location.search).toEqual({ page: 3 });
  });

  it("says one product without a range", async () => {
    mocks.catalog = gear(13);
    await renderShop("/shop?page=2");
    expect(status()).toHaveTextContent("Showing 13 of 13 products available to browse.");
  });

  it("shortens a long list of pages", async () => {
    mocks.catalog = gear(144);
    await renderShop("/shop?page=6");
    const shown = within(pager())
      .getAllByRole("link")
      .map((item) => item.getAttribute("aria-label"));
    expect(shown).toEqual([
      "Previous page",
      "Page 1",
      "Page 5",
      "Page 6",
      "Page 7",
      "Page 12",
      "Next page",
    ]);
    expect(within(pager()).getAllByText("More pages")).toHaveLength(2);
  });
});

describe("Shop paging with search and category", () => {
  beforeEach(() => {
    mocks.catalog = [...gear(20, "Band"), ...gear(20, "Cap", hats)];
    mocks.searches["band"] = mocks.catalog.slice(0, 20);
    mocks.searches["cap"] = mocks.catalog.slice(20);
  });

  it("counts pages after search and category and keeps both in the links", async () => {
    await renderShop("/shop?q=band&category=aa-1&page=2");
    expect(cards()).toHaveLength(8);
    expect(status()).toHaveTextContent('Showing 13 to 20 of 20 products found for "band" in Tops.');
    expect(link("Page 1")).toHaveAttribute("href", "/shop?q=band&category=aa-1");
    const card = cardHref("Band 13");
    expect(card).toContain("q=band");
    expect(card).toContain("category=aa-1");
    expect(card).toContain("page=2");
  });

  it("goes back to page 1 for a new search, a cleared search and a category", async () => {
    const router = await renderShop("/shop?page=3");
    const input = screen.getByRole("searchbox");
    await act(async () => {
      fireEvent.change(input, { target: { value: "cap" } });
      fireEvent.submit(input.closest("form")!);
    });
    expect(router.state.location.search).toEqual({ q: "cap" });
    expect(cards()[0]).toBe("Cap 1");
    await follow("Page 2");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    });
    expect(router.state.location.search).toEqual({});
    expect(cards()[0]).toBe("Band 1");
    await follow("Page 2");
    const category = screen.getByRole("radio", { name: "Hats" });
    category.focus();
    await act(async () => {
      fireEvent.click(category);
    });
    expect(router.state.location.search).toEqual({ category: "aa-2" });
    expect(cards()[0]).toBe("Cap 1");
    expect(category).toHaveFocus();
  });
});
