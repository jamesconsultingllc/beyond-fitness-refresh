import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/admin/content/image")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleAdminContentImage } = await import("../../../../lib/content-images.server");
        return handleAdminContentImage(request);
      },
      POST: async ({ request }) => {
        const { handleAdminContentImage } = await import("../../../../lib/content-images.server");
        return handleAdminContentImage(request);
      },
    },
  },
});
