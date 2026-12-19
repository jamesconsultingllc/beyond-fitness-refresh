import { rootRouteId } from "@tanstack/react-router";
import { describe, expect, it, vi } from "vitest";
import { getRouter } from "../../apps/admin/src/router";
import { adminStatus } from "../../apps/admin/src/lib/admin-status.server";
import { siteOrigins } from "@bpf/shared/site";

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

  const status = (origin: string) =>
    new Request(`${siteOrigins.admin}/api/content/admin-status?path=/about`, {
      headers: { origin },
    });

  it("returns only an edit ID to the signed-in paired storefront", async () => {
    const response = await adminStatus(
      status(siteOrigins.public),
      async () => ({ email: "editor@example.com" }),
      async (path) => ({ id: "about", slug: path }),
    );
    expect(response.headers.get("access-control-allow-origin")).toBe(siteOrigins.public);
    expect(response.headers.get("access-control-allow-credentials")).toBe("true");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toEqual({ page: { id: "about" } });
  });

  it("does not look up pages for other origins or unauthenticated requests", async () => {
    const auth = vi.fn(async () => new Response(null, { status: 401 }));
    const resolve = vi.fn();
    expect((await adminStatus(status("https://other.example"), auth, resolve)).status).toBe(403);
    expect(auth).not.toHaveBeenCalled();
    expect((await adminStatus(status(siteOrigins.public), auth, resolve)).status).toBe(401);
    expect(resolve).not.toHaveBeenCalled();
  });
});
