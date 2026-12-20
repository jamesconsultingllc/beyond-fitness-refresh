import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { CartDrawer, CartButton } from "../../apps/public/src/components/CartDrawer";
import { CartProvider } from "../../apps/public/src/lib/cart";

const mocks = vi.hoisted(() => ({ checkout: vi.fn(), catalogError: false }));
vi.mock("../../apps/public/src/lib/checkout", async (original) => ({
  ...(await original<typeof import("../../apps/public/src/lib/checkout")>()),
  startCheckout: mocks.checkout,
}));
vi.mock("../../apps/public/src/lib/catalog", () => ({
  useCatalog: () => ({
    data: [
      {
        id: "tee",
        name: "Tee",
        description: "",
        price: 2500,
        priceId: "gid://shopify/ProductVariant/1",
      },
    ],
    isError: mocks.catalogError,
  }),
}));
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  Link: ({ children, ...props }: { children: ReactNode; to?: string }) => (
    <a {...props} href="/shop">
      {children}
    </a>
  ),
}));

function showCart(lines: { productId: string; priceId: string; quantity: number }[]) {
  window.localStorage.setItem("bpf-shopify-cart-v1", JSON.stringify(lines));
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CartProvider>
        <CartButton />
        <CartDrawer />
      </CartProvider>
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: /Cart,/ }));
}

beforeEach(() => {
  window.localStorage.clear();
  mocks.catalogError = false;
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Shopify cart accessibility", () => {
  it("keeps unavailable stored items visible and blocks checkout until they are removed", async () => {
    showCart([{ productId: "gone", priceId: "gid://shopify/ProductVariant/9", quantity: 1 }]);
    expect(await screen.findByText("This item is no longer available.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Checkout" })).toBeDisabled();
    const remove = screen.getByRole("button", { name: /Remove unavailable item/ });
    remove.focus();
    fireEvent.click(remove);
    await waitFor(() =>
      expect(screen.getByRole("link", { name: "Browse the shop" })).toHaveFocus(),
    );
    expect(screen.getByRole("status")).toHaveTextContent("Your cart is empty.");
    expect(mocks.checkout).not.toHaveBeenCalled();
  });

  it("announces checkout failures inside the drawer and preserves the cart for correction", async () => {
    mocks.checkout.mockRejectedValue(new Error("Only one tee is available. Lower the quantity."));
    showCart([{ productId: "tee", priceId: "gid://shopify/ProductVariant/1", quantity: 2 }]);
    fireEvent.click(await screen.findByRole("button", { name: "Checkout" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Only one tee is available.");
    expect(screen.getByRole("spinbutton", { name: "Quantity" })).toHaveValue(2);
    expect(screen.getByRole("button", { name: "Checkout" })).toBeEnabled();
  });

  it("restores focus to the real opener when the drawer closes", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <CartProvider>
          <CartButton />
          <CartDrawer />
        </CartProvider>
      </QueryClientProvider>,
    );
    const opener = screen.getByRole("button", { name: /Cart,/ });
    opener.focus();
    fireEvent.click(opener);
    fireEvent.click(await screen.findByRole("button", { name: "Close" }));
    await waitFor(() => expect(opener).toHaveFocus());
  });
});
