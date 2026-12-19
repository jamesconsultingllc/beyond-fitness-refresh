import { useEffect, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { Pencil } from "lucide-react";
import { siteOrigins } from "@bpf/shared/site";

export function AdminEditLink() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [pageId, setPageId] = useState<string | null>(null);
  useEffect(() => {
    setPageId(null);
    if (window.location.origin !== siteOrigins.public || pathname.startsWith("/api/")) return;
    const controller = new AbortController();
    fetch(`${siteOrigins.admin}/api/content/admin-status?path=${encodeURIComponent(pathname)}`, {
      credentials: "include",
      redirect: "error",
      headers: { accept: "application/json" },
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) return null;
        return (await response.json()) as { page?: { id: string } | null };
      })
      .then((result) => {
        if (!controller.signal.aborted) setPageId(result?.page?.id ?? null);
      })
      .catch(() => {
        // Visitors and signed-out admins simply see the normal public page.
      });
    return () => controller.abort();
  }, [pathname]);
  if (!pageId) return null;
  return (
    <div className="border-b border-border bg-card px-4 py-2 text-sm">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
        <p>You are viewing this page as an admin.</p>
        <a
          href={`${siteOrigins.admin}/admin/content/${encodeURIComponent(pageId)}`}
          className="inline-flex min-h-11 items-center gap-2 font-semibold text-copper underline underline-offset-4"
        >
          <Pencil className="size-4" aria-hidden="true" /> Edit this page
        </a>
      </div>
    </div>
  );
}
