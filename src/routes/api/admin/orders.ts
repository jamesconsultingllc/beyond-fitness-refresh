import { createFileRoute } from "@tanstack/react-router";

// Admin Orders API (GET list or ?id= detail / POST mark shipped). Cloudflare Access protects
// /api/admin*, and the handler verifies the Access token itself.
const handle = async ({ request }: { request: Request }) => {
  const { handleOrders } = await import("@/lib/admin-orders.server");
  return handleOrders(request);
};

export const Route = createFileRoute("/api/admin/orders")({
  server: { handlers: { GET: handle, POST: handle } },
});
