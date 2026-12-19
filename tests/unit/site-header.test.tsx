import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SiteHeader } from "../../apps/public/src/components/SiteHeader";
import { Route as RootRoute } from "../../apps/public/src/routes/__root";
import { resolveShopifyStoreConfig } from "@bpf/shared/shopify-core";

const mocks = vi.hoisted(() => ({ store: vi.fn() }));

vi.mock("../../apps/public/src/lib/shopify", () => ({
  shopifyStoreQuery: { queryKey: ["shopify-store"], queryFn: mocks.store, retry: false },
}));
vi.mock("../../apps/public/src/lib/content.functions", () => ({
  navigationQueryOptions: () => ({
    queryKey: ["published-navigation"],
    queryFn: () => [{ title: "Shop", slug: "/shop" }],
  }),
}));
vi.mock("../../apps/public/src/components/CartDrawer", () => ({
  CartButton: () => <button type="button">Cart, 0 items</button>,
  CartDrawer: () => null,
}));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  Link: ({ children, className }: { children: ReactNode; className?: string }) => (
    <a href="#" className={className}>
      {children}
    </a>
  ),
}));

const accountUrl = "https://bpf-development.myshopify.com/account";

function loadRoot() {
  const loader = RootRoute.options.loader as unknown as (args: {
    context: { queryClient: QueryClient };
  }) => Promise<{ accountUrl: string | null }>;
  return loader({ context: { queryClient: new QueryClient() } });
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("SiteHeader account link", () => {
  it("links My Account before the cart and in the mobile menu", () => {
    const client = new QueryClient();
    client.setQueryData(["published-navigation"], [{ title: "Shop", slug: "/shop" }]);
    render(
      <QueryClientProvider client={client}>
        <SiteHeader accountUrl={accountUrl} />
      </QueryClientProvider>,
    );
    const account = screen.getByRole("link", { name: "My Account" });
    expect(account).toHaveAttribute("href", accountUrl);
    expect(
      account.compareDocumentPosition(screen.getByRole("button", { name: /^Cart/ })) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open menu" }));
    const mobile = screen.getByRole("navigation", { name: "Mobile" });
    expect(within(mobile).getByRole("link", { name: "My Account" })).toHaveAttribute(
      "href",
      accountUrl,
    );
  });

  it("serializes the account URL from the root loader and drops it when the store config fails", async () => {
    mocks.store.mockResolvedValueOnce(resolveShopifyStoreConfig("bpf-development.myshopify.com"));
    await expect(loadRoot()).resolves.toEqual({ accountUrl });
    mocks.store.mockRejectedValueOnce(new Error("SHOPIFY_STORE_DOMAIN is invalid"));
    await expect(loadRoot()).resolves.toEqual({ accountUrl: null });
  });
});
