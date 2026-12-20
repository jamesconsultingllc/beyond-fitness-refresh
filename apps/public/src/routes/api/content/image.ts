import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/content/image")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handlePublicContentImage } = await import("../../../lib/published.server");
        return handlePublicContentImage(request);
      },
    },
  },
});
