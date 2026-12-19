import { createFileRoute } from "@tanstack/react-router";

// Admin photo upload (multipart). Cloudflare Access protects /api/admin*, and the handler
// verifies the Access token itself (src/lib/admin-auth.server.ts).
export const Route = createFileRoute("/api/admin/photo")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleRetiredCommerce } = await import("../../../lib/commerce-retired.server");
        return handleRetiredCommerce(request);
      },
    },
  },
});
