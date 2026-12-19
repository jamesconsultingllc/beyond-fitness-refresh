import { createFileRoute } from "@tanstack/react-router";

// Admin Inventory API (GET list / PUT update). Cloudflare Access protects /api/admin*, and the
// handler verifies the Access token itself (src/lib/admin-auth.server.ts).
const handle = async ({ request }: { request: Request }) => {
  const { handleRetiredCommerce } = await import("../../../lib/commerce-retired.server");
  return handleRetiredCommerce(request);
};

export const Route = createFileRoute("/api/admin/inventory")({
  server: { handlers: { GET: handle, PUT: handle } },
});
