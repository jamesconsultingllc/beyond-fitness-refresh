import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Route as ShopRoute } from "@/routes/shop";
import { Route as NewProductRoute } from "@/routes/admin/inventory/new";
import { Route as InventoryRoute } from "@/routes/admin/inventory/index";
import type { Product } from "@/lib/catalog-core";
import type { InventoryRow } from "@/lib/admin-inventory-core";

const mocks = vi.hoisted(() => ({ add: vi.fn(), navigate: vi.fn() }));
const products: Product[] = [
  {
    id: "red",
    style: "tee",
    name: "Training Tee",
    description: "Test tee",
    color: "Red",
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
  useCatalog: () => ({ data: products, isPending: false, isError: false }),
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

describe("Accessible selection controls", () => {
  it("navigates shop colors without losing focus and resets only the purchase options", async () => {
    const Page = ShopRoute.options.component!;
    render(<Page />);
    const group = screen.getByRole("radiogroup", { name: "Training Tee color" });
    const red = within(group).getByRole("radio", { name: "Red" });
    const blue = within(group).getByRole("radio", { name: "Blue" });
    const green = within(group).getByRole("radio", { name: "Green (sold out)" });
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

  it("supports single-choice admin groups and independent size toggles", async () => {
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
    const small = screen.getByRole("button", { name: "S" });
    const medium = screen.getByRole("button", { name: "M" });
    fireEvent.click(small);
    fireEvent.click(medium);
    expect(small).toHaveAttribute("aria-pressed", "true");
    expect(medium).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(small);
    expect(small).toHaveAttribute("aria-pressed", "false");
    expect(medium).toHaveAttribute("aria-pressed", "true");
    const sizes = screen.getByRole("radiogroup", { name: "Sizes" });
    await move(
      within(sizes).getByRole("radio", { name: "Comes in sizes" }),
      "ArrowRight",
      within(sizes).getByRole("radio", { name: "One size" }),
    );
    expect(screen.queryByRole("button", { name: "M" })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "In stock" })).toBeInTheDocument();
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
    expect(screen.getByRole("textbox", { name: "Other size" })).toHaveAccessibleDescription(
      "Add at least one size",
    );
    expect(screen.getAllByRole("alert")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "S" }));
    fireEvent.click(screen.getByRole("button", { name: "Create product" }));
    expect(
      screen.getByRole("textbox", { name: "Price for every size" }),
    ).toHaveAccessibleDescription(
      "You can give a size its own price below. Enter a price of $0.50 or more",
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
    fireEvent.click(screen.getByRole("button", { name: "S" }));
    fireEvent.click(screen.getByRole("button", { name: "M" }));
    const price = screen.getByRole("textbox", { name: "Price for size S" });
    const stock = screen.getByRole("textbox", { name: "In stock for size S" });
    const otherPrice = screen.getByRole("textbox", { name: "Price for size M" });
    const otherStock = screen.getByRole("textbox", { name: "In stock for size M" });
    fireEvent.change(price, { target: { value: "0.10" } });
    fireEvent.change(stock, { target: { value: "-1" } });
    fireEvent.change(otherPrice, { target: { value: "1.00" } });
    fireEvent.change(otherStock, { target: { value: "-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Create product" }));

    expect(price).toHaveAttribute("aria-invalid", "true");
    expect(price).toHaveAccessibleDescription("Price must be $0.50 or more");
    expect(stock).toHaveAttribute("aria-invalid", "true");
    expect(stock).toHaveAccessibleDescription("Stock must be a whole number");
    expect(otherPrice).toHaveAttribute("aria-invalid", "false");
    expect(otherPrice).not.toHaveAttribute("aria-describedby");
    expect(otherStock).toHaveAccessibleDescription("Stock must be a whole number");

    fireEvent.change(stock, { target: { value: "2" } });
    expect(stock).toHaveAttribute("aria-invalid", "false");
    expect(stock).not.toHaveAttribute("aria-describedby");
    expect(price).toHaveAccessibleDescription("Price must be $0.50 or more");
    fireEvent.change(price, { target: { value: "1.00" } });
    expect(price).toHaveAttribute("aria-invalid", "false");
    expect(price).not.toHaveAttribute("aria-describedby");
    expect(otherStock).toHaveAccessibleDescription("Stock must be a whole number");
  });
});
