import { createFileRoute } from "@tanstack/react-router";

// Admin Orders API (GET list or ?id= detail / POST mark shipped). Cloudflare Access protects
// /api/admin*, and the handler verifies the Access token itself.
const handle = async ({ request }: { request: Request }) => {
  const { handleRetiredCommerce } = await import("../../../lib/commerce-retired.server");
  return handleRetiredCommerce(request);
};

export const Route = createFileRoute("/api/admin/orders")({
  server: { handlers: { GET: handle, POST: handle } },
});
