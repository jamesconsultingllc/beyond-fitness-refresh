import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { routeTree } from "../../apps/public/src/routeTree.gen";

// Match routes without running loaders or rendering: loaders may need a server or
// network the test run lacks, and jsdom never loads the stylesheets React waits on.
describe("App routing", () => {
  it.each([
    "/admin/content",
    "/api/admin/content",
    "/api/internal/content/page",
    "/api/content/admin-status",
  ])("does not register %s on the public site", (path) => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    expect(router.matchRoutes(path).at(-1)?.routeId).toBe(rootRouteId);
  });

  it("matches a page for / instead of falling back to not found", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const matches = router.matchRoutes("/");

    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
  });

  it("matches the dedicated pricing page", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    expect(router.matchRoutes("/pricing").at(-1)?.routeId).toBe("/pricing");
  });

  it("matches product details without rendering the Shop listing as a parent", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    const matches = router.matchRoutes("/shop/123");
    expect(matches.at(-1)?.routeId).toBe("/shop_/$productId");
    expect(matches.at(-1)?.params).toEqual({ productId: "123" });
    expect(matches.some((match) => match.routeId === "/shop")).toBe(false);
  });
});
