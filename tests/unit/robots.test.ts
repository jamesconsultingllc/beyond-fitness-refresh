import { describe, expect, it } from "vitest";
import { isIndexableHost, withRobotsHeader } from "@bpf/shared/robots";

const respond = (url: string, init?: ResponseInit) =>
  withRobotsHeader(new Request(url), new Response("<html></html>", init));

describe("robots header", () => {
  it("lets only the production hosts be indexed", () => {
    expect(isIndexableHost("beyondphysicalfitness.com")).toBe(true);
    expect(isIndexableHost("www.beyondphysicalfitness.com")).toBe(true);
    expect(isIndexableHost("WWW.BeyondPhysicalFitness.com.")).toBe(true);
    for (const host of [
      "dev.beyondphysicalfitness.com",
      "admin.beyondphysicalfitness.com",
      "shop.beyondphysicalfitness.com",
      "feature-storefront-ui-beyond-physical-fitness-dev.bpf-c77.workers.dev",
      "beyond-physical-fitness-dev.bpf-c77.workers.dev",
      "beyond-physical-fitness.bpf-c77.workers.dev",
      "localhost",
      "beyondphysicalfitness.com.evil.example",
    ]) {
      expect(isIndexableHost(host), host).toBe(false);
    }
  });

  it("adds noindex on dev/preview hosts and keeps the response intact", async () => {
    const res = respond("https://dev.beyondphysicalfitness.com/shop", {
      status: 404,
      headers: { "content-type": "text/html", "cache-control": "no-store" },
    });
    expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(res.status).toBe(404);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.text()).toBe("<html></html>");
  });

  it("leaves production responses untouched", () => {
    expect(respond("https://beyondphysicalfitness.com/shop").headers.has("x-robots-tag")).toBe(
      false,
    );
  });

  it("works on responses with immutable headers", () => {
    const immutable = Response.redirect("https://dev.beyondphysicalfitness.com/contact", 307);
    const res = withRobotsHeader(
      new Request("https://dev.beyondphysicalfitness.com/contact-us"),
      immutable,
    );
    expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(res.headers.get("location")).toBe("https://dev.beyondphysicalfitness.com/contact");
  });
});
