import { cleanup, render, screen, waitFor } from "@testing-library/react";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { afterEach, describe, expect, it } from "vitest";
import { SiteNavLink } from "../../apps/public/src/components/SiteNavLink";

afterEach(cleanup);

const items = [
  { title: "Home", slug: "/" },
  { title: "Pricing", slug: "/pricing" },
  { title: "Store", slug: "/shop" },
  { title: "Resources", slug: "/pages/resources" },
];

describe("Current page navigation", () => {
  it.each(items)("marks only $slug with an underline and aria-current", async (current) => {
    const root = createRootRoute({
      component: () => (
        <nav>
          {items.map((item) => (
            <SiteNavLink key={item.slug} item={item} className="nav-link" />
          ))}
        </nav>
      ),
    });
    const routes = ["/", "/pricing", "/shop", "/pages/$slug"].map((path) =>
      createRoute({ getParentRoute: () => root, path, component: () => null }),
    );
    const router = createRouter({
      routeTree: root.addChildren(routes),
      history: createMemoryHistory({ initialEntries: [current.slug] }),
    });
    await router.load();
    render(<RouterProvider router={router} />);
    await waitFor(() => {
      const active = screen.getByRole("link", {
        name:
          current.slug === "/shop"
            ? "Shop"
            : current.slug === "/pricing"
              ? "Training Packages"
              : current.title,
      });
      expect(active).toHaveAttribute("aria-current", "page");
      expect(active).toHaveClass("underline", "decoration-2", "underline-offset-8");
      for (const link of screen.getAllByRole("link")) {
        expect(link).toHaveClass("nav-link");
        if (link !== active) {
          expect(link).not.toHaveAttribute("aria-current");
          expect(link).not.toHaveClass("underline");
        }
      }
    });
  });
});
