import { siteOrigins } from "@bpf/shared/site";
import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { AdminNav } from "../../apps/admin/src/components/admin/admin-nav";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
}));

describe("admin navigation", () => {
  it("lists Website content first and opens Shopify admin and the public website in new tabs", () => {
    render(<AdminNav shopifyAdminUrl="https://shopify.example.test/admin" />);

    const nav = within(screen.getByRole("navigation", { name: "Admin" }));
    const links = nav.getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual([
      "Website content",
      "Shopify admin (opens in a new tab)",
      "View website (opens in a new tab)",
    ]);

    const shopify = nav.getByRole("link", { name: "Shopify admin (opens in a new tab)" });
    expect(shopify).toHaveAttribute("href", "https://shopify.example.test/admin");
    expect(shopify).toHaveAttribute("target", "_blank");
    expect(shopify).toHaveAttribute("rel", "noreferrer");

    const website = nav.getByRole("link", { name: "View website (opens in a new tab)" });
    expect(website).toHaveAttribute("href", siteOrigins.public);
    expect(website).toHaveAttribute("target", "_blank");
    expect(website).toHaveAttribute("rel", "noreferrer");
  });
});
