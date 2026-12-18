import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Route as ShopRoute } from "@/routes/shop";
import { Route as NewProductRoute } from "@/routes/admin/inventory/new";
import { Route as InventoryRoute } from "@/routes/admin/inventory/index";
import type { Product } from "@/lib/catalog-core";
import type { InventoryRow } from "@/lib/admin-inventory-core";
import { seedPages } from "@/lib/content-seeds";
import { resolveShopifyStoreConfig, type ShopFilters } from "@/lib/shopify-core";
import { ContentRenderer } from "@/components/content/ContentRenderer";
import { site } from "@/lib/site";

const mocks = vi.hoisted(() => ({
  add: vi.fn(),
  navigate: vi.fn(),
  catalogError: false,
  fullCatalogUnavailable: false,
  fullCatalogError: false,
  catalogFetching: false,
  refetch: vi.fn(),
  catalogSearch: vi.fn(),
}));
let customProducts: Product[] | undefined;
let searchProducts: Record<string, Product[]> = {};
const products: Product[] = [
  {
    id: "red",
    style: "tee",
    name: "Training Tee",
    description: "Test tee",
    color: "Red",
    colorHex: "#ff0000",
    price: 2500,
    variants: [
      { priceId: "red-s", label: "S", price: 2500 },
      { priceId: "red-m", label: "M", price: 3000 },
    ],
  },
  {
    id: "blue",
    style: "tee",
    name: "Training Tee",
    description: "Test tee",
    color: "Blue",
    price: 3500,
    variants: [
      { priceId: "blue-s", label: "S", price: 3500, soldOut: true },
      { priceId: "blue-m", label: "M", price: 4000 },
    ],
  },
  {
    id: "green",
    style: "tee",
    name: "Training Tee",
    description: "Test tee",
    color: "Green",
    image: "https://cdn.shopify.com/tee.jpg",
    price: 2000,
    priceId: "green-price",
    soldOut: true,
  },
];
const rows: InventoryRow[] = [
  {
    productId: "tee",
    productName: "Training Tee",
    priceId: "tee-s",
    variant: "S",
    price: 2500,
    active: true,
    inStock: 2,
    status: "low",
    style: null,
    color: null,
    colorHex: null,
    image: null,
    visible: true,
    description: "",
  },
];

vi.mock("@/lib/catalog", () => ({
  catalogQuery: {},
  useCatalog: (search = "") => {
    mocks.catalogSearch(search);
    return {
      data: search
        ? (searchProducts[search] ?? [])
        : mocks.fullCatalogUnavailable
          ? undefined
          : (customProducts ?? products),
      isPending: !search && mocks.fullCatalogUnavailable && !mocks.fullCatalogError,
      isError: mocks.catalogError || (!search && mocks.fullCatalogError),
      isFetching: mocks.catalogFetching,
      refetch: mocks.refetch,
    };
  },
}));
vi.mock("@/lib/shopify", () => ({
  shopifyStoreQuery: {},
  useShopifyStore: () => ({
    data: resolveShopifyStoreConfig("bpf-development.myshopify.com"),
  }),
}));
vi.mock("@/lib/cart", () => ({
  useCart: () => ({ add: mocks.add, setOpen: vi.fn() }),
}));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  useNavigate: () => mocks.navigate,
  Link: ({ children }: { children: ReactNode }) => <a href="#">{children}</a>,
}));
vi.mock("@/components/admin/stock-editing", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/admin/stock-editing")>()),
  InventoryGate: ({ children }: { children: (rows: InventoryRow[]) => ReactNode }) =>
    children(rows),
}));
vi.mock("@/components/admin/photo-upload", () => ({
  NewProductPhoto: () => <input aria-label="Photo URL" />,
}));

beforeEach(() => {
  vi.spyOn(ShopRoute, "useSearch").mockReturnValue({});
  vi.spyOn(ShopRoute, "useNavigate").mockReturnValue(mocks.navigate);
  customProducts = undefined;
  searchProducts = {};
  mocks.catalogError = false;
  mocks.fullCatalogUnavailable = false;
  mocks.fullCatalogError = false;
  mocks.catalogFetching = false;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  mocks.navigate.mockReset();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

async function move(from: HTMLElement, key: string, to: HTMLElement) {
  from.focus();
  fireEvent.keyDown(from, { key });
  await waitFor(() => {
    expect(to).toHaveFocus();
    expect(to).toHaveAttribute("aria-checked", "true");
  });
  fireEvent.keyUp(to, { key });
}

function renderShop() {
  const Page = ShopRoute.options.component!;
  const client = new QueryClient();
  client.setQueryData(["published-page", "/shop"], { content: seedPages["shop"], version: 1 });
  const page = () => (
    <QueryClientProvider client={client}>
      <Page />
    </QueryClientProvider>
  );
  const view = render(page());
  mocks.navigate.mockImplementation(({ search }: { search: ShopFilters }) => {
    vi.mocked(ShopRoute.useSearch).mockReturnValue(search);
    view.rerender(page());
  });
  return { rerender: () => view.rerender(page()) };
}

const sizeAndType = (size: string, type: string, typeName = "Type") => [
  { name: "Size", value: size },
  { name: typeName, value: type },
];

describe("Shop category filters", () => {
  const tees = products.map((product) => ({
    ...product,
    updatedAt: 1,
    category: { id: "gid://shopify/TaxonomyCategory/aa-1-13-8", name: "T-Shirts" },
  }));
  const hat: Product = {
    id: "hat",
    name: "Cap",
    description: "",
    price: 1500,
    priceId: "cap",
    soldOut: true,
    category: { id: "gid://shopify/TaxonomyCategory/aa-2-17", name: "Hats" },
  };
  const bundle: Product = {
    id: "bundle",
    name: "Bundle",
    description: "",
    price: 2000,
    priceId: "bundle",
    category: null,
  };

  it("counts distinct categories, not colors, and ignores stale category URLs when hidden", () => {
    vi.mocked(ShopRoute.useSearch).mockReturnValue({ category: "aa-1-13-8" });
    customProducts = [bundle];
    const view = renderShop();
    expect(screen.queryByRole("group", { name: "Categories" })).toBeNull();
    expect(screen.getByRole("article")).toHaveTextContent("Bundle");
    customProducts = [...tees, bundle];
    view.rerender();
    expect(screen.queryByRole("group", { name: "Categories" })).toBeNull();
    expect(screen.getAllByRole("article")).toHaveLength(2);
  });

  it("includes sold-out styles, keeps grouped colors and restores unassigned products in All", () => {
    customProducts = [...tees, hat, bundle];
    renderShop();
    const menu = within(screen.getByRole("group", { name: "Categories" }));
    expect(menu.getAllByRole("radio")).toHaveLength(3);
    const hats = menu.getByRole("radio", { name: "Hats" });
    hats.focus();
    fireEvent.click(hats);
    expect(hats).toHaveFocus();
    expect(hats).toBeChecked();
    expect(screen.getByText("1 product in Hats available to browse.")).toHaveAttribute(
      "role",
      "status",
    );
    expect(screen.getByRole("article")).toHaveTextContent("Cap");
    expect(screen.getByRole("button", { name: "Sold out" })).toBeDisabled();
    fireEvent.click(menu.getByRole("radio", { name: "T-Shirts" }));
    expect(screen.getByText("1 product in T-Shirts available to browse.")).toBeInTheDocument();
    expect(screen.getByRole("article")).toHaveTextContent("Training Tee");
    expect(screen.getByRole("radio", { name: "Blue" })).toBeEnabled();
    fireEvent.click(menu.getByRole("radio", { name: "All products" }));
    expect(screen.getAllByRole("article")).toHaveLength(3);
    expect(screen.getByRole("heading", { name: "Bundle" })).toBeVisible();
  });

  it("intersects a restored search with the full menu, including zero matches, without submitting drafts", () => {
    customProducts = [...tees, hat, bundle];
    searchProducts["tee"] = tees;
    vi.mocked(ShopRoute.useSearch).mockReturnValue({ q: "tee", category: "aa-2-17" });
    mocks.fullCatalogUnavailable = true;
    const view = renderShop();
    expect(screen.queryByRole("group", { name: "Categories" })).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("Loading products.");
    expect(screen.queryByRole("article")).toBeNull();
    mocks.fullCatalogUnavailable = false;
    view.rerender();
    expect(screen.getByRole("radio", { name: "Hats" })).toBeChecked();
    expect(screen.getByText('0 products found for "tee" in Hats.')).toHaveAttribute(
      "role",
      "status",
    );
    expect(screen.getByText(/Choose All products/)).toBeVisible();
    expect(screen.queryByRole("article")).toBeNull();
    const input = screen.getByRole("searchbox");
    fireEvent.change(input, { target: { value: "draft" } });
    fireEvent.click(screen.getByRole("radio", { name: "T-Shirts" }));
    expect(input).toHaveValue("draft");
    expect(screen.getByText('1 product found for "tee" in T-Shirts.')).toBeVisible();
    expect(mocks.navigate).toHaveBeenLastCalledWith({
      search: { q: "tee", category: "aa-1-13-8" },
      replace: true,
      resetScroll: false,
    });
    fireEvent.submit(input.closest("form")!);
    expect(screen.getByText('0 products found for "draft" in T-Shirts.')).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(screen.getByRole("radio", { name: "T-Shirts" })).toBeChecked();
    expect(screen.getByRole("article")).toHaveTextContent("Training Tee");
  });

  it("keeps the requested category through pending and failed full-catalog reads", () => {
    vi.mocked(ShopRoute.useSearch).mockReturnValue({ q: "tee", category: "aa-2-17" });
    mocks.fullCatalogUnavailable = true;
    searchProducts["tee"] = tees;
    const view = renderShop();
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(mocks.navigate).toHaveBeenCalledWith(
      expect.objectContaining({
        search: { category: "aa-2-17" },
      }),
    );
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "tee" } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    mocks.fullCatalogError = true;
    view.rerender();
    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
    expect(screen.queryByRole("article")).toBeNull();
    mocks.fullCatalogUnavailable = false;
    customProducts = [...tees, hat];
    view.rerender();
    expect(screen.getByRole("radio", { name: "Hats" })).toBeChecked();
    expect(screen.getByText('0 products found for "tee" in Hats.')).toBeVisible();
  });

  it("uses newer full-catalog assignments and distinguishes identical Shopify labels by ID", () => {
    const updated = { id: "gid://shopify/TaxonomyCategory/aa-1", name: "Hats" };
    customProducts = [
      hat,
      ...tees.map((product, index) => ({
        ...product,
        ...(index === 0 ? { id: "navy", color: "Navy" } : {}),
        category: updated,
        updatedAt: 2,
      })),
    ];
    searchProducts["tee"] = tees;
    vi.mocked(ShopRoute.useSearch).mockReturnValue({ q: "tee", category: "aa-1" });
    renderShop();
    expect(screen.getByRole("radio", { name: "Hats (aa-1)" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Hats (aa-2-17)" })).not.toBeChecked();
    expect(screen.getByText('1 product found for "tee" in Hats (aa-1).')).toBeVisible();
    expect(screen.getByRole("article")).toHaveTextContent("Training Tee");
  });

  it("does not replace newer search stock or categories with an older cached catalog", () => {
    const current = { ...hat, category: tees[0]!.category, updatedAt: 2 };
    searchProducts["cap"] = [current];
    vi.mocked(ShopRoute.useSearch).mockReturnValue({ q: "cap", category: "aa-1-13-8" });
    customProducts = [...tees, hat];
    const view = renderShop();
    customProducts = [...tees, { ...hat, updatedAt: 1, soldOut: false }];
    view.rerender();
    expect(screen.getByRole("article")).toHaveTextContent("Cap");
    expect(screen.getByRole("button", { name: "Sold out" })).toBeDisabled();
  });

  it("releases a removed filter without trapping focus or hiding the remaining catalog", () => {
    customProducts = [...tees, hat, bundle];
    const view = renderShop();
    const option = screen.getByRole("radio", { name: "Hats" });
    option.focus();
    fireEvent.click(option);
    customProducts = [...tees, bundle];
    view.rerender();
    expect(screen.getByRole("searchbox")).toHaveFocus();
    expect(screen.queryByRole("group", { name: "Categories" })).toBeNull();
    expect(screen.getAllByRole("article")).toHaveLength(2);
  });
});

describe("Shop product search", () => {
  it("restores a submitted search from the URL when returning from product details", () => {
    searchProducts["green tee"] = [products[2]!];
    vi.mocked(ShopRoute.useSearch).mockReturnValue({ q: "green tee" });
    renderShop();
    expect(screen.getByRole("searchbox", { name: "Search products" })).toHaveValue("green tee");
    expect(mocks.catalogSearch).toHaveBeenLastCalledWith("green tee");
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(mocks.navigate).toHaveBeenCalledWith({
      search: {},
      replace: true,
      resetScroll: false,
    });
  });

  it("submits a trimmed query, preserves sold-out results and clears back to the full shop", () => {
    searchProducts["green tee"] = [products[2]!];
    renderShop();
    const search = screen.getByRole("searchbox", { name: "Search products" });
    expect(search).toHaveAttribute("maxlength", "200");
    fireEvent.change(search, { target: { value: "  green tee  " } });
    expect(mocks.catalogSearch).toHaveBeenLastCalledWith("");
    search.focus();
    fireEvent.submit(search.closest("form")!);
    expect(mocks.catalogSearch).toHaveBeenLastCalledWith("green tee");
    expect(search).toHaveValue("green tee");
    expect(search).toHaveFocus();
    expect(screen.getByText('1 product found for "green tee".')).toHaveAttribute("role", "status");
    expect(screen.getByRole("button", { name: "Sold out" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Add to cart" })).not.toBeInTheDocument();
    fireEvent.change(search, { target: { value: "draft query" } });
    expect(screen.getByText('1 product found for "green tee".')).toBeInTheDocument();
    const clear = screen.getByRole("button", { name: "Clear search" });
    clear.focus();
    fireEvent.click(clear);
    expect(search).toHaveFocus();
    expect(search).toHaveValue("");
    expect(mocks.catalogSearch).toHaveBeenLastCalledWith("");
    expect(screen.getByRole("button", { name: "Add to cart" })).toBeEnabled();
  });

  it("shows a query-specific empty state, loading feedback and recoverable search errors", async () => {
    const view = renderShop();
    const search = screen.getByRole("searchbox", { name: "Search products" });
    fireEvent.change(search, { target: { value: "missing" } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    expect(screen.getByText('0 products found for "missing".')).toBeInTheDocument();
    expect(screen.getByText(/No matching products/)).toBeInTheDocument();
    expect(screen.queryByText(/New gear is coming soon/)).not.toBeInTheDocument();
    mocks.catalogFetching = true;
    view.rerender();
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent('Searching products for "missing".');
    expect(status.closest('[aria-busy="true"]')).toBeNull();
    expect(search).toBeEnabled();
    mocks.catalogFetching = false;
    mocks.catalogError = true;
    view.rerender();
    expect(status).toHaveTextContent("The shop couldn't search right now. Try again.");
    expect(screen.queryByText(/No matching products/)).not.toBeInTheDocument();
    mocks.refetch.mockResolvedValueOnce({ isError: true });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(mocks.refetch).toHaveBeenCalledTimes(1));
    expect(mocks.catalogSearch).toHaveBeenLastCalledWith("missing");
    expect(search).toHaveValue("missing");
  });

  it("submits whitespace as browsing all products and lets the same query be retried", () => {
    renderShop();
    const search = screen.getByRole("searchbox", { name: "Search products" });
    fireEvent.change(search, { target: { value: "   " } });
    fireEvent.submit(search.closest("form")!);
    expect(mocks.catalogSearch).toHaveBeenLastCalledWith("");
    expect(search).toHaveValue("");
    expect(screen.getByRole("button", { name: "Add to cart" })).toBeEnabled();
    fireEvent.change(search, { target: { value: "tee" } });
    fireEvent.submit(search.closest("form")!);
    mocks.refetch.mockClear();
    fireEvent.submit(search.closest("form")!);
    expect(mocks.refetch).toHaveBeenCalledTimes(1);
  });
});

describe("Accessible selection controls", () => {
  it("updates visible and announced sale prices with the selected variant and color", () => {
    customProducts = products.map((p) => ({
      ...p,
      compareAtPrice: 9000,
      variants: p.variants?.map((v, i) => ({
        ...v,
        ...(p.id === "red" ? { compareAtPrice: i === 0 ? 4500 : 5000 } : {}),
      })),
    }));
    renderShop();
    const article = screen.getByRole("article");
    const regular = () => article.querySelector("s");
    const size = screen.getByRole("combobox", { name: "Size" });
    const status = document.getElementById(size.getAttribute("aria-describedby")!)!;
    expect(regular()).toHaveTextContent("$45.00");
    expect(regular()).toHaveClass("text-foreground");
    expect(regular()?.parentElement).toHaveTextContent("Sale price $25.00, regular price $45.00");
    expect(status).toHaveTextContent("Size: S. Sale price $25.00, regular price $45.00. Available");
    fireEvent.change(size, { target: { value: "red-m" } });
    expect(regular()).toHaveTextContent("$50.00");
    expect(status).toHaveTextContent("Size: M. Sale price $30.00, regular price $50.00. Available");
    fireEvent.click(screen.getByRole("button", { name: "Add to cart" }));
    expect(mocks.add).toHaveBeenCalledWith(
      expect.objectContaining({ priceId: "red-m", quantity: 1 }),
    );
    fireEvent.click(screen.getByRole("radio", { name: "Blue" }));
    expect(regular()).toBeNull();
    expect(status).toHaveTextContent("Size: M. $40.00. Available");
    expect(status).not.toHaveTextContent(/Sale price|regular price/);
  });

  it.each([undefined, 0, 7499, 7000])(
    "shows only the actual price when compare-at is not a sale: %s",
    (compareAtPrice) => {
      customProducts = [
        {
          id: "bundle",
          name: "Bundle",
          description: "",
          price: 7499,
          compareAtPrice,
          priceId: "gid://shopify/ProductVariant/11",
        },
      ];
      renderShop();
      const article = screen.getByRole("article");
      expect(article.querySelector("s")).toBeNull();
      expect(within(article).getByText("$74.99")).toBeInTheDocument();
      expect(article).not.toHaveTextContent(/Sale price|regular price/);
    },
  );

  it("shows a single-variant product's regular price with explicit accessible wording", () => {
    customProducts = [
      {
        id: "bundle",
        name: "Bundle",
        description: "",
        price: 7499,
        compareAtPrice: 9000,
        priceId: "gid://shopify/ProductVariant/11",
      },
    ];
    renderShop();
    const article = screen.getByRole("article");
    expect(article.querySelector("s")).toHaveTextContent("$90.00");
    expect(article.querySelector("s")?.parentElement).toHaveTextContent(
      "Sale price $74.99, regular price $90.00",
    );
    expect(within(article).getByRole("status")).toHaveTextContent(
      "Sale price $74.99, regular price $90.00. Available",
    );
  });

  it("selects size and type independently and refuses missing or sold-out combinations", () => {
    const options = sizeAndType;
    customProducts = [
      {
        id: "structured-tee",
        name: "Training Tee",
        description: "Test tee",
        price: 2500,
        variants: [
          {
            priceId: "tee-s-unisex",
            label: "Size: S, Type: Unisex",
            price: 2500,
            compareAtPrice: 3000,
            options: options("S", "Unisex"),
          },
          {
            priceId: "tee-m-unisex",
            label: "Size: M, Type: Unisex",
            price: 3500,
            compareAtPrice: 4500,
            options: options("M", "Unisex"),
          },
          {
            priceId: "tee-m-women",
            label: "Size: M, Type: Women's",
            price: 4000,
            options: options("M", "Women's"),
            soldOut: true,
          },
        ],
      },
    ];
    renderShop();
    const size = screen.getByRole("combobox", { name: "Size" });
    const type = screen.getByRole("combobox", { name: "Type" });
    expect(size).toHaveValue("S");
    expect(type).toHaveValue("Unisex");
    fireEvent.change(size, { target: { value: "M" } });
    expect(type).toHaveValue("Unisex");
    expect(screen.getByText("$35.00")).toBeInTheDocument();
    fireEvent.change(type, { target: { value: "Women's" } });
    expect(size).toHaveValue("M");
    expect(screen.getByRole("button", { name: "Sold out" })).toBeDisabled();
    expect(screen.getByRole("spinbutton", { name: "Quantity" })).toBeDisabled();
    fireEvent.change(size, { target: { value: "S" } });
    expect(type).toHaveValue("Women's");
    expect(screen.getByRole("button", { name: "Unavailable" })).toBeDisabled();
    const statusId = size.getAttribute("aria-describedby")!;
    expect(document.getElementById(statusId)).toHaveTextContent("This combination is unavailable");
    expect(document.getElementById(statusId)).toHaveAttribute("role", "status");
    expect(document.getElementById(statusId)).toHaveTextContent("No price for this combination.");
    expect(document.getElementById(statusId)).not.toHaveTextContent(/Sale price|regular price/);
    expect(screen.getByRole("article").querySelector("s")).toBeNull();
    expect(mocks.add).not.toHaveBeenCalled();
    fireEvent.change(type, { target: { value: "Unisex" } });
    fireEvent.click(screen.getByRole("button", { name: "Add to cart" }));
    expect(mocks.add).toHaveBeenCalledWith({
      productId: "structured-tee",
      priceId: "tee-s-unisex",
      variantLabel: "Size: S, Type: Unisex",
      quantity: 1,
    });
  });

  it("asks again when a catalog refresh renames a choice instead of picking another variant", () => {
    const tee = (typeName: string, type: string): Product[] => [
      {
        id: "structured-tee",
        name: "Training Tee",
        description: "Test tee",
        price: 2500,
        variants: ["S", "M"].map((size) => ({
          priceId: `tee-${size}`,
          label: `Size: ${size}, ${typeName}: ${type}`,
          price: 2500,
          options: sizeAndType(size, type, typeName),
        })),
      },
    ];
    customProducts = tee("Type", "Unisex");
    const view = renderShop();
    fireEvent.change(screen.getByRole("combobox", { name: "Size" }), { target: { value: "M" } });
    customProducts = tee("Fit", "Regular");
    view.rerender();
    const size = screen.getByRole("combobox", { name: "Size" });
    const fit = screen.getByRole("combobox", { name: "Fit" });
    expect(size).toHaveValue("M");
    expect(fit).toHaveValue("");
    expect(within(fit).getByRole("option", { name: "Choose Fit" })).toBeDisabled();
    expect(within(size).getByRole("option", { name: "S" })).toBeInTheDocument();
    expect(document.getElementById(fit.getAttribute("aria-describedby")!)).toHaveTextContent(
      "Choose Fit.",
    );
    expect(screen.getByRole("button", { name: "Choose options" })).toBeDisabled();
    fireEvent.change(fit, { target: { value: "Regular" } });
    fireEvent.click(screen.getByRole("button", { name: "Add to cart" }));
    expect(mocks.add).toHaveBeenCalledWith(expect.objectContaining({ priceId: "tee-M" }));
  });

  it.each([true, false])(
    "preserves catalog retry focus without stealing moved focus (%s)",
    async (stayOnRetry) => {
      mocks.catalogError = true;
      let finish: ((value: { isError: boolean }) => void) | undefined;
      mocks.refetch.mockImplementation(
        () =>
          new Promise<{ isError: boolean }>((resolve) => {
            finish = resolve;
          }),
      );
      const Page = ShopRoute.options.component!;
      const client = new QueryClient();
      client.setQueryData(["published-page", "/shop"], { content: seedPages["shop"], version: 1 });
      render(
        <QueryClientProvider client={client}>
          <Page />
        </QueryClientProvider>,
      );
      const retry = screen.getByRole("button", { name: "Try again" });
      retry.focus();
      fireEvent.click(retry);
      expect(retry).toBeInTheDocument();
      expect(retry).toBeDisabled();
      const moved = screen.getByRole("link", { name: /Shop nutrition/ });
      if (!stayOnRetry) moved.focus();
      mocks.catalogError = false;
      finish?.({ isError: false });
      await waitFor(() =>
        expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument(),
      );
      expect(
        stayOnRetry ? screen.getByRole("heading", { name: "Shop products" }) : moved,
      ).toHaveFocus();
    },
  );

  it("shows both external shop resources in the hero before products", () => {
    const Page = ShopRoute.options.component!;
    const client = new QueryClient();
    client.setQueryData(["published-page", "/shop"], { content: seedPages["shop"], version: 1 });
    render(
      <QueryClientProvider client={client}>
        <Page />
      </QueryClientProvider>,
    );
    const resources = screen.getByRole("navigation", { name: "More ways to shop" });
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading.closest("section")).toContainElement(resources);
    const nutrition = within(resources).getByRole("link", {
      name: "Shop nutrition on Herbalife (opens in new tab)",
    });
    const equipment = within(resources).getByRole("link", {
      name: "Recommended equipment on Amazon (opens in new tab)",
    });
    const nutritionCard = within(resources).getByRole("heading", {
      name: "Looking for nutrition?",
      level: 2,
    }).parentElement!;
    expect(nutritionCard).toContainElement(nutrition);
    expect(
      within(nutritionCard).getByText(
        "Shakes, supplements and more from our Herbalife nutrition line.",
      ),
    ).toBeInTheDocument();
    const equipmentCard = within(resources).getByRole("heading", {
      name: "Looking for equipment?",
      level: 2,
    }).parentElement!;
    expect(equipmentCard).toContainElement(equipment);
    expect(
      within(equipmentCard).getByText("Browse our recommended workout equipment on Amazon."),
    ).toBeInTheDocument();
    expect(nutrition).toHaveAttribute("href", site.nutrition);
    expect(equipment).toHaveAttribute("href", "https://a.co/0gLX15K2");
    for (const link of [nutrition, equipment]) {
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
      link.focus();
      expect(link).toHaveFocus();
      expect(
        link.compareDocumentPosition(screen.getByRole("heading", { name: "Products" })) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
    expect(screen.getAllByRole("link", { name: /Shop nutrition/ })).toHaveLength(1);
  });

  it("keeps protected shop resources usable without selecting an editable field in previews", () => {
    const select = vi.fn();
    const content = seedPages["shop"]!;
    const view = render(<ContentRenderer content={content} mode="draft" onSelectTarget={select} />);
    const resources = screen.getByRole("navigation", { name: "More ways to shop" });
    for (const link of within(resources).getAllByRole("link")) {
      const event = new MouseEvent("click", { bubbles: true, cancelable: true });
      link.addEventListener("click", (click) => click.preventDefault(), { once: true });
      let canceledByEditor = true;
      link.addEventListener(
        "click",
        () => {
          canceledByEditor = event.defaultPrevented;
        },
        { capture: true, once: true },
      );
      fireEvent(link, event);
      expect(canceledByEditor).toBe(false);
    }
    expect(select).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("heading", { level: 1 }));
    expect(select).toHaveBeenCalledWith({ sectionId: "shop-header", field: "title" });
    view.rerender(<ContentRenderer content={seedPages["about"]!} />);
    expect(screen.queryByRole("navigation", { name: "More ways to shop" })).not.toBeInTheDocument();
  });

  it("navigates shop colors without losing focus and resets only the purchase options", async () => {
    const Page = ShopRoute.options.component!;
    const client = new QueryClient();
    client.setQueryData(["published-page", "/shop"], { content: seedPages["shop"], version: 1 });
    render(
      <QueryClientProvider client={client}>
        <Page />
      </QueryClientProvider>,
    );
    const group = screen.getByRole("radiogroup", { name: "Training Tee color" });
    const red = within(group).getByRole("radio", { name: "Red" });
    const blue = within(group).getByRole("radio", { name: "Blue" });
    const green = within(group).getByRole("radio", { name: "Green (sold out)" });
    expect(red.querySelector("span")).toHaveStyle({ backgroundColor: "#ff0000" });
    expect(blue).toHaveTextContent("Blue");
    expect(green.querySelector("img")).toBeNull();
    expect(green).toHaveTextContent("Green");
    fireEvent.change(screen.getByRole("combobox", { name: "Size" }), {
      target: { value: "red-m" },
    });
    expect(screen.getByText("$30.00")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Increase quantity" }));
    await move(red, "ArrowRight", blue);
    expect(screen.getByRole("combobox", { name: "Size" })).toHaveValue("blue-m");
    expect(screen.getByRole("spinbutton", { name: "Quantity" })).toHaveValue(1);
    expect(screen.getByText("$40.00")).toBeInTheDocument();
    expect(red).toHaveAttribute("tabindex", "-1");
    expect(blue).toHaveAttribute("tabindex", "0");
    expect(green).toHaveAttribute("tabindex", "-1");
    fireEvent.click(screen.getByRole("button", { name: "Add to cart" }));
    expect(mocks.add).toHaveBeenCalledWith({
      productId: "blue",
      priceId: "blue-m",
      variantLabel: "M",
      quantity: 1,
    });
    await move(blue, "ArrowDown", green);
    expect(screen.getByRole("button", { name: "Sold out" })).toBeDisabled();
    await move(green, "ArrowRight", red);
    expect(screen.getByRole("combobox", { name: "Size" })).toHaveValue("red-s");
    await move(red, "ArrowLeft", green);
    await move(green, "ArrowUp", blue);
  });

  it("supports single-choice admin groups and independent size actions", async () => {
    const Page = NewProductRoute.options.component!;
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Page />
      </QueryClientProvider>,
    );
    const type = screen.getByRole("radiogroup", { name: "Type" });
    const clothing = within(type).getByRole("radio", { name: "Clothing" });
    const other = within(type).getByRole("radio", { name: "Other goods" });
    await move(clothing, "ArrowRight", other);
    await move(other, "ArrowRight", clothing);
    fireEvent.click(screen.getByRole("button", { name: "Add size S to this product" }));
    fireEvent.click(screen.getByRole("button", { name: "Add size M to this product" }));
    expect(
      screen.getByRole("textbox", { name: /Price, this product, size S/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("textbox", { name: /Price, this product, size M/ }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove size S from this product" }));
    expect(
      screen.queryByRole("textbox", { name: /Price, this product, size S/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("textbox", { name: /Price, this product, size M/ }),
    ).toBeInTheDocument();
    const sizes = screen.getByRole("radiogroup", { name: "Sizes" });
    await move(
      within(sizes).getByRole("radio", { name: "Comes in sizes" }),
      "ArrowRight",
      within(sizes).getByRole("radio", { name: "One size" }),
    );
    expect(
      screen.queryByRole("textbox", { name: /Price, this product, size M/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /In stock, this product/ })).toBeInTheDocument();
  });

  it("changes inventory filters with arrow keys and preserves the focused filter", async () => {
    const Page = InventoryRoute.options.component!;
    render(<Page />);
    const group = screen.getByRole("radiogroup", { name: "Show" });
    const attention = within(group).getByRole("radio", { name: "Needs attention 1" });
    const all = within(group).getByRole("radio", { name: "All 1" });
    const soldOut = within(group).getByRole("radio", { name: "Sold out 0" });
    await move(attention, "ArrowRight", all);
    expect(screen.getByText("Training Tee")).toBeInTheDocument();
    await move(all, "ArrowRight", soldOut);
    expect(screen.queryByText("Training Tee")).not.toBeInTheDocument();
    expect(screen.getByText("Nothing in this list.")).toBeInTheDocument();
    await move(soldOut, "ArrowLeft", all);
    await move(all, "ArrowLeft", attention);
    expect(screen.getByText("Training Tee")).toBeInTheDocument();
  });

  it("announces product validation errors, describes invalid fields and focuses the first one", async () => {
    const Page = NewProductRoute.options.component!;
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Page />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Create product" }));
    const name = screen.getByRole("textbox", { name: "Name" });
    await waitFor(() => expect(name).toHaveFocus());
    expect(name).toHaveAccessibleDescription("Enter a name");
    expect(
      screen.getByRole("textbox", { name: "Other size for this product" }),
    ).toHaveAccessibleDescription("Add at least one size.");
    expect(screen.getAllByRole("alert")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Add size S to this product" }));
    fireEvent.click(screen.getByRole("button", { name: "Create product" }));
    expect(screen.getByRole("textbox", { name: "Default price ($)" })).toHaveAccessibleDescription(
      "Used for every size unless you give a size its own price below. Enter a price of $0.50 or more",
    );
  });

  it("describes size price and stock errors independently", () => {
    const Page = NewProductRoute.options.component!;
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Page />
      </QueryClientProvider>,
    );
    fireEvent.change(screen.getByRole("textbox", { name: "Name" }), {
      target: { value: "Training Tee" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add size S to this product" }));
    fireEvent.click(screen.getByRole("button", { name: "Add size M to this product" }));
    const price = screen.getByRole("textbox", { name: /Price, this product, size S/ });
    const stock = screen.getByRole("textbox", { name: /In stock, this product, size S/ });
    const otherPrice = screen.getByRole("textbox", { name: /Price, this product, size M/ });
    const otherStock = screen.getByRole("textbox", { name: /In stock, this product, size M/ });
    fireEvent.change(price, { target: { value: "0.10" } });
    fireEvent.change(stock, { target: { value: "-1" } });
    fireEvent.change(otherPrice, { target: { value: "1.00" } });
    fireEvent.change(otherStock, { target: { value: "-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Create product" }));

    expect(price).toHaveAttribute("aria-invalid", "true");
    expect(price).toHaveAccessibleDescription("Price must be $0.50 or more.");
    expect(stock).toHaveAttribute("aria-invalid", "true");
    expect(stock).toHaveAccessibleDescription(
      "Stock must be a whole number, or empty for unlimited.",
    );
    expect(otherPrice).toHaveAttribute("aria-invalid", "false");
    expect(otherPrice).not.toHaveAttribute("aria-describedby");
    expect(otherStock).toHaveAccessibleDescription(
      "Stock must be a whole number, or empty for unlimited.",
    );

    fireEvent.change(stock, { target: { value: "2" } });
    expect(stock).toHaveAttribute("aria-invalid", "false");
    expect(stock).not.toHaveAttribute("aria-describedby");
    expect(price).toHaveAccessibleDescription("Price must be $0.50 or more.");
    fireEvent.change(price, { target: { value: "1.00" } });
    expect(price).toHaveAttribute("aria-invalid", "false");
    expect(price).not.toHaveAttribute("aria-describedby");
    expect(otherStock).toHaveAccessibleDescription(
      "Stock must be a whole number, or empty for unlimited.",
    );
  });

  it("keeps validation descriptions separate across colors and one-size rows", async () => {
    const Page = NewProductRoute.options.component!;
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Page />
      </QueryClientProvider>,
    );
    fireEvent.change(screen.getByRole("textbox", { name: "Name" }), {
      target: { value: "Training Tee" },
    });
    fireEvent.click(screen.getByRole("radio", { name: "One size" }));
    fireEvent.click(screen.getByRole("button", { name: "Add another color" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Color 1 name" }), {
      target: { value: "Red" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "Color 2 name" }), {
      target: { value: "Blue" },
    });
    const redPrice = screen.getByRole("textbox", { name: /Price, Red/ });
    const redStock = screen.getByRole("textbox", { name: /In stock, Red/ });
    const bluePrice = screen.getByRole("textbox", { name: /Price, Blue/ });
    const blueStock = screen.getByRole("textbox", { name: /In stock, Blue/ });
    fireEvent.change(redPrice, { target: { value: "0.10" } });
    fireEvent.change(redStock, { target: { value: "-1" } });
    fireEvent.change(bluePrice, { target: { value: "1.00" } });
    fireEvent.change(blueStock, { target: { value: "-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Create product" }));
    await waitFor(() => expect(redPrice).toHaveFocus());
    expect(redPrice).toHaveAccessibleDescription("Price must be $0.50 or more.");
    expect(redStock).toHaveAccessibleDescription(
      "Stock must be a whole number, or empty for unlimited.",
    );
    expect(bluePrice).not.toHaveAttribute("aria-describedby");
    expect(blueStock).toHaveAccessibleDescription(
      "Stock must be a whole number, or empty for unlimited.",
    );
    expect(redStock.getAttribute("aria-describedby")).not.toBe(
      blueStock.getAttribute("aria-describedby"),
    );
  });
});
