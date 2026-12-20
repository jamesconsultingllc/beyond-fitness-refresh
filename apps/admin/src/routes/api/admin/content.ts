import { createFileRoute } from "@tanstack/react-router";

const handle = async ({ request }: { request: Request }) => {
  const { handleAdminContent } = await import("../../../lib/admin-content.server");
  return handleAdminContent(request);
};

export const Route = createFileRoute("/api/admin/content")({
  server: { handlers: { GET: handle, POST: handle } },
});
