import { afterEach, describe, expect, it, vi } from "vitest";
import { handleRetiredCommerce } from "../../apps/admin/src/lib/commerce-retired.server";
import { requireAdmin } from "../../apps/admin/src/lib/admin-auth.server";

vi.mock("../../apps/admin/src/lib/admin-auth.server", () => ({ requireAdmin: vi.fn() }));
afterEach(() => vi.clearAllMocks());

describe("Retired Stripe commerce endpoints", () => {
  it("preserves authentication failures rather than exposing the admin handoff", async () => {
    const denied = new Response("Sign in required", { status: 401 });
    vi.mocked(requireAdmin).mockResolvedValue(denied);
    expect(await handleRetiredCommerce(new Request("https://example.com/api/admin/orders"))).toBe(
      denied,
    );
  });

  it("rejects authenticated writes explicitly instead of mutating the old catalog", async () => {
    vi.mocked(requireAdmin).mockResolvedValue({ email: "admin@example.test" });
    const request = new Request("https://example.com/api/admin/catalog", {
      method: "POST",
      headers: { origin: "https://example.com", "content-type": "application/json" },
      body: JSON.stringify({ action: "create" }),
    });
    const response = await handleRetiredCommerce(request);
    expect(response.status).toBe(410);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      error: "Shop commerce has moved to Shopify admin. Manage products, stock and orders there.",
    });
    expect(requireAdmin).toHaveBeenCalledWith(request, undefined, [
      "application/json",
      "multipart/form-data",
    ]);
  });
});
