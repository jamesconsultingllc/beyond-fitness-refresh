import { rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { getRouter } from "../../apps/admin/src/router";

describe("independent admin site", () => {
  it("owns the editor and its APIs but not the storefront", () => {
    const router = getRouter();
    expect(router.matchRoutes("/admin/content/home").at(-1)?.routeId).toBe(
      "/admin/content/$pageId",
    );
    expect(router.matchRoutes("/api/admin/content").at(-1)?.routeId).toBe("/api/admin/content");
    expect(router.matchRoutes("/shop").at(-1)?.routeId).toBe(rootRouteId);
    expect(router.matchRoutes("/api/contact").at(-1)?.routeId).toBe(rootRouteId);
  });

  it("offers the public site no credentialed admin endpoint", () => {
    expect(getRouter().matchRoutes("/api/content/admin-status").at(-1)?.routeId).toBe(rootRouteId);
  });
});
