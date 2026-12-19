import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { AdminNav } from "../../apps/admin/src/components/admin/admin-nav";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
}));

describe("admin navigation", () => {
  it("lists Website content first and opens Shopify admin in a new tab", () => {
    render(<AdminNav shopifyAdminUrl="https://shopify.example.test/admin" />);

    const links = within(screen.getByRole("navigation", { name: "Admin" })).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual([
      "Website content",
      "Shopify admin (opens in a new tab)",
    ]);
    expect(links[1]).toHaveAttribute("href", "https://shopify.example.test/admin");
    expect(links[1]).toHaveAttribute("target", "_blank");
    expect(links[1]).toHaveAttribute("rel", "noreferrer");
  });
});
