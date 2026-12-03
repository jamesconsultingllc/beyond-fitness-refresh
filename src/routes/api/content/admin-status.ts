import { createFileRoute } from "@tanstack/react-router";
import { requireAdmin } from "@/lib/admin-auth.server";
import { seedForPath } from "@/lib/content-seeds";

// A no-store status probe, not an editing action. Unauthenticated visitors receive a
// normal 200 with no admin controls; a verified admin gets only the public page's editor ID.
export const Route = createFileRoute("/api/content/admin-status")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const user = await requireAdmin(request);
        const path = new URL(request.url).searchParams.get("path") ?? "/";
        let page: { id: string; slug: string } | null = null;
        if (!(user instanceof Response)) {
          try {
            const { resolveAdminPath } = await import("@/lib/content-store.server");
            page = await resolveAdminPath(path);
          } catch {
            const id = seedForPath(path);
            page = id ? { id, slug: path } : null;
          }
        }
        return Response.json(
          { user: user instanceof Response ? null : user.email, page },
          { headers: { "cache-control": "no-store, private" } },
        );
      },
    },
  },
});
