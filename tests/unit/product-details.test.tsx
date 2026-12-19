import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StyleCard } from "../../apps/public/src/components/ShopProducts";
import {
  ProductDetailsContent,
  ProductNotFound,
  ProductPageFrame,
} from "../../apps/public/src/components/ProductDetails";
import { catalogQuery } from "../../apps/public/src/lib/catalog";
import { groupByStyle, type Product } from "@bpf/shared/catalog-core";

const mocks = vi.hoisted(() => ({ add: vi.fn() }));
vi.mock("../../apps/public/src/lib/cart", () => ({
  useCart: () => ({ add: mocks.add, setOpen: vi.fn() }),
}));
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  Link: ({
    to,
    params,
    search,
    hash,
    children,
    className,
  }: {
    to: string;
    params?: { productId: string };
    search?: { color?: string; q?: string };
    hash?: string;
    children: ReactNode;
    className?: string;
  }) => (
    <a
      className={className}
      href={
        params
          ? `/shop/${params.productId}?${new URLSearchParams({
              ...(search?.color ? { color: search.color } : {}),
              ...(search?.q ? { q: search.q } : {}),
            })}`
          : `${to}${search?.q ? `?q=${encodeURIComponent(search.q)}` : ""}${hash ? `#${hash}` : ""}`
      }
    >
      {children}
    </a>
  ),
}));

const products: Product[] = [
  {
    id: "gid://shopify/Product/123#Red",
    style: "gid://shopify/Product/123",
    name: "Training Tee",
    color: "Red",
    description: "Soft cotton.\nMade for training.",
    image: "https://cdn.shopify.com/red.jpg",
    price: 2500,
    variants: [
      {
        priceId: "gid://shopify/ProductVariant/1",
        label: "S",
        price: 2500,
        options: [{ name: "Size", value: "S" }],
      },
      {
        priceId: "gid://shopify/ProductVariant/2",
        label: "M",
        price: 3000,
        options: [{ name: "Size", value: "M" }],
        soldOut: true,
      },
    ],
  },
  {
    id: "gid://shopify/Product/123#Blue",
    style: "gid://shopify/Product/123",
    name: "Training Tee",
    color: "Blue",
    description: "Soft cotton.\nMade for training.",
    price: 3500,
    priceId: "gid://shopify/ProductVariant/3",
  },
];
const style = groupByStyle(products)[0]!;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Product details", () => {
  it("links card photos and names to one product URL with the selected color", () => {
    render(<StyleCard style={style} />);
    expect(screen.getByRole("link", { name: "Training Tee – Red" })).toHaveAttribute(
      "href",
      "/shop/123?color=Red",
    );
    expect(screen.getByRole("link", { name: "Training Tee" })).toHaveAttribute(
      "href",
      "/shop/123?color=Red",
    );
    fireEvent.click(screen.getByRole("radio", { name: "Blue" }));
    expect(screen.getByRole("link", { name: "Training Tee – Blue" })).toHaveAttribute(
      "href",
      "/shop/123?color=Blue",
    );
    expect(screen.getByRole("button", { name: "Add to cart" }).closest("a")).toBeNull();
  });

  it("loads the requested color and adds its exact variant and quantity", () => {
    render(<StyleCard style={style} detail initialColor="Blue" />);
    expect(screen.getByRole("heading", { level: 1, name: "Training Tee" })).toBeVisible();
    expect(screen.getByRole("radio", { name: "Blue" })).toHaveAttribute("aria-checked", "true");
    fireEvent.change(screen.getByRole("spinbutton", { name: "Quantity" }), {
      target: { value: "2" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add to cart" }));
    expect(mocks.add).toHaveBeenCalledWith({
      productId: products[1]!.id,
      priceId: "gid://shopify/ProductVariant/3",
      quantity: 2,
      variantLabel: undefined,
    });
  });

  it("retains option stock restrictions and variant-specific pricing on details", () => {
    render(<StyleCard style={style} detail />);
    fireEvent.change(screen.getByRole("combobox", { name: "Size" }), {
      target: { value: "M" },
    });
    expect(screen.getByRole("status")).toHaveTextContent("$30.00. Sold out");
    expect(screen.getByRole("button", { name: "Sold out" })).toBeDisabled();
    expect(mocks.add).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole("combobox", { name: "Size" }), {
      target: { value: "S" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add to cart" }));
    expect(mocks.add).toHaveBeenCalledWith(
      expect.objectContaining({ priceId: "gid://shopify/ProductVariant/1", quantity: 1 }),
    );
  });

  it("focuses the product heading on entry but not during option changes", () => {
    render(
      <ProductPageFrame>
        <StyleCard style={style} detail />
      </ProductPageFrame>,
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
    const size = screen.getByRole("combobox", { name: "Size" });
    size.focus();
    fireEvent.change(size, { target: { value: "M" } });
    expect(size).toHaveFocus();
  });

  it("offers a focused unavailable heading and a route back for removed products", () => {
    render(<ProductNotFound />);
    expect(screen.getByRole("heading", { name: "Product unavailable" })).toHaveFocus();
    expect(screen.getByRole("link", { name: "Back to shop" })).toHaveAttribute(
      "href",
      "/shop#products-heading",
    );
    expect(screen.queryByRole("button", { name: "Add to cart" })).not.toBeInTheDocument();
  });

  it("uses live catalog stock/prices and removes disappeared products without reloading", async () => {
    const client = new QueryClient();
    client.setQueryData(catalogQuery.queryKey, products);
    render(
      <QueryClientProvider client={client}>
        <ProductDetailsContent
          loadedStyle={style}
          loadedCatalog={products}
          shopSearch={{ q: "training tee" }}
        />
      </QueryClientProvider>,
    );
    expect(screen.getByRole("link", { name: "Back to shop" })).toHaveAttribute(
      "href",
      "/shop?q=training%20tee#products-heading",
    );
    await waitFor(() => expect(client.getQueryData(catalogQuery.queryKey)).toEqual(products));
    await act(async () => {
      client.setQueryData(
        catalogQuery.queryKey,
        products.map((product) => ({
          ...product,
          soldOut: true,
          variants: product.variants?.map((variant) => ({
            ...variant,
            price: 4200,
            soldOut: true,
          })),
        })),
      );
    });
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("$42.00. Sold out"));
    expect(screen.getByRole("button", { name: "Sold out" })).toBeDisabled();
    await act(async () => {
      client.setQueryData(catalogQuery.queryKey, []);
    });
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "Product unavailable" })).toHaveFocus(),
    );
    expect(screen.queryByRole("button", { name: "Add to cart" })).not.toBeInTheDocument();
  });

  it.each([false, true])(
    "requires deliberate color reselection (arrowHeld=%s)",
    async (arrowHeld) => {
      const client = new QueryClient();
      client.setQueryData(catalogQuery.queryKey, products);
      render(
        <QueryClientProvider client={client}>
          <ProductDetailsContent
            loadedStyle={style}
            loadedCatalog={products}
            initialColor={arrowHeld ? "Red" : "Blue"}
          />
        </QueryClientProvider>,
      );
      await waitFor(() => expect(client.getQueryData(catalogQuery.queryKey)).toEqual(products));
      if (arrowHeld) {
        const red = screen.getByRole("radio", { name: "Red" });
        red.focus();
        fireEvent.keyDown(red, { key: "ArrowRight" });
        await waitFor(() => expect(screen.getByRole("radio", { name: "Blue" })).toHaveFocus());
      } else {
        screen.getByRole("radio", { name: "Blue" }).focus();
      }
      await act(async () => {
        client.setQueryData(catalogQuery.queryKey, [products[0]!]);
      });
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "Choose color" })).toBeDisabled(),
      );
      expect(screen.getByRole("status")).toHaveTextContent(
        "The selected color is no longer available.",
      );
      expect(screen.getByRole("radio", { name: "Red" })).toHaveAttribute("aria-checked", "false");
      expect(screen.getByRole("radio", { name: "Red" })).toHaveFocus();
      if (arrowHeld)
        fireEvent.keyUp(screen.getByRole("radio", { name: "Red" }), { key: "ArrowRight" });
      fireEvent.click(screen.getByRole("radio", { name: "Red" }));
      expect(screen.getByRole("radio", { name: "Red" })).toHaveFocus();
      fireEvent.click(screen.getByRole("button", { name: "Add to cart" }));
      expect(mocks.add).toHaveBeenCalledWith(
        expect.objectContaining({ priceId: "gid://shopify/ProductVariant/1" }),
      );
    },
  );

  it("hydrates a fresh full catalog before accepting an older browser catalog", async () => {
    const client = new QueryClient();
    client.setQueryData(catalogQuery.queryKey, products);
    const fresh = products.map((product) => ({
      ...product,
      soldOut: true,
      variants: product.variants?.map((variant) => ({ ...variant, soldOut: true, price: 4200 })),
    }));
    render(
      <QueryClientProvider client={client}>
        <ProductDetailsContent
          loadedStyle={groupByStyle(fresh)[0]!}
          loadedCatalog={fresh}
          initialColor="Red"
        />
      </QueryClientProvider>,
    );
    expect(screen.getByRole("button", { name: "Sold out" })).toBeDisabled();
    await waitFor(() => expect(client.getQueryData(catalogQuery.queryKey)).toEqual(fresh));
    expect(screen.getByRole("button", { name: "Sold out" })).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("$42.00. Sold out");
  });
});
