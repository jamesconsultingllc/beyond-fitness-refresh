import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AdminEditLink } from "../../apps/public/src/components/AdminEditLink";

const origins = vi.hoisted(() => ({ public: "", admin: "https://admin.example.test" }));
vi.mock("@bpf/shared/site", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@bpf/shared/site")>()),
  siteOrigins: origins,
}));
vi.mock("@tanstack/react-router", () => ({
  useRouterState: ({ select }: { select: (state: { location: { pathname: string } }) => string }) =>
    select({ location: { pathname: "/about" } }),
}));

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  origins.public = window.location.origin;
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

describe("public admin edit link", () => {
  it("asks only the paired admin site, with credentials and no redirects", async () => {
    fetchMock.mockResolvedValue(Response.json({ page: { id: "about" } }));
    render(<AdminEditLink />);

    const link = await screen.findByRole("link", { name: "Edit this page" });
    expect(link).toHaveAttribute("href", "https://admin.example.test/admin/content/about");
    expect(fetchMock).toHaveBeenCalledWith(
      "https://admin.example.test/api/content/admin-status?path=%2Fabout",
      expect.objectContaining({ credentials: "include", redirect: "error" }),
    );
  });

  it("does not ask from Previews or any other origin", async () => {
    origins.public = "https://dev.example.test";
    render(<AdminEditLink />);
    await act(async () => {});

    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("shows nothing when the admin site denies, redirects or fails", async () => {
    const outcomes = [
      () => Promise.resolve(new Response(null, { status: 401 })),
      () => Promise.reject(new TypeError("Failed to fetch: redirect")),
    ];
    for (const outcome of outcomes) {
      fetchMock.mockImplementationOnce(outcome);
      const { unmount } = render(<AdminEditLink />);
      await act(async () => {});
      expect(screen.queryByRole("link")).toBeNull();
      unmount();
    }
    expect(fetchMock).toHaveBeenCalledTimes(outcomes.length);
  });
});
