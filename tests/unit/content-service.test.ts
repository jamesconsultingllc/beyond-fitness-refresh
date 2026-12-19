import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getPublishedNavigation,
  getPublishedPage,
  handlePublicContentImage,
} from "../../apps/public/src/lib/published.server";
import {
  authorizeContentServiceRequest,
  fetchContentService,
} from "@bpf/content/content-service.server";

let originalEnv: Record<string, unknown> | undefined;

beforeEach(() => {
  originalEnv = globalThis.__env__;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  globalThis.__env__ = originalEnv;
  vi.restoreAllMocks();
});

describe("published content service binding", () => {
  it("uses the service binding and shared token for published page and navigation reads", async () => {
    const fetch = vi.fn(async (request: Request) => {
      const url = new URL(request.url);
      if (url.pathname.endsWith("/page")) return Response.json(null);
      return Response.json([{ title: "About", slug: "/about" }]);
    });
    globalThis.__env__ = {
      BPF_CONTENT_SERVICE_TOKEN: "shared-token",
      CONTENT_SERVICE: { fetch },
    };

    await expect(getPublishedPage("/about")).resolves.toBeNull();
    await expect(getPublishedNavigation()).resolves.toEqual([{ title: "About", slug: "/about" }]);

    expect(fetch).toHaveBeenCalledTimes(2);
    for (const [request] of fetch.mock.calls) {
      expect(request.headers.get("x-bpf-content-service-token")).toBe("shared-token");
    }
    expect(new URL(fetch.mock.calls[0]![0].url).searchParams.get("slug")).toBe("/about");
  });

  it("fails closed when the public Worker has no content service configuration", async () => {
    globalThis.__env__ = {};

    await expect(getPublishedPage("/about")).rejects.toThrow(
      "Published content service responded 503",
    );
  });

  it("forwards public image reads without granting direct R2 access", async () => {
    const key = "123e4567-e89b-42d3-a456-426614174000.jpg";
    const fetch = vi.fn(
      async (_request: Request) =>
        new Response("image", { headers: { "content-type": "image/jpeg" } }),
    );
    globalThis.__env__ = {
      BPF_CONTENT_SERVICE_TOKEN: "shared-token",
      CONTENT_SERVICE: { fetch },
    };

    const response = await handlePublicContentImage(
      new Request(`https://site.example/api/content/image?key=${key}`),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/jpeg");
    expect(await response.text()).toBe("image");
    expect(new URL(fetch.mock.calls[0]![0].url).searchParams.get("key")).toBe(key);
  });

  it("rejects internal requests without the configured service token", () => {
    globalThis.__env__ = { BPF_CONTENT_SERVICE_TOKEN: "shared-token" };

    expect(
      authorizeContentServiceRequest(
        new Request("https://internal.example/api/internal/content/page"),
      ),
    )?.toMatchObject({ status: 404 });
    expect(
      authorizeContentServiceRequest(
        new Request("https://internal.example/api/internal/content/page", {
          headers: { "x-bpf-content-service-token": "shared-token" },
        }),
      ),
    ).toBeNull();
  });

  it("returns an explicit unavailable response when the service binding or token is missing", async () => {
    globalThis.__env__ = {};

    const response = await fetchContentService("/api/internal/content/navigation");

    expect(response.status).toBe(503);
  });
});
