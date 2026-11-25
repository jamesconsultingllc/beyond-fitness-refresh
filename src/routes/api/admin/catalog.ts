import { createFileRoute } from "@tanstack/react-router";

// Admin product editing API (POST, one action per request). Cloudflare Access protects
// /api/admin*, and the handler verifies the Access token itself (src/lib/admin-auth.server.ts).
export const Route = createFileRoute("/api/admin/catalog")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleCatalog } = await import("@/lib/admin-catalog.server");
        return handleCatalog(request);
      },
    },
  },
});
