import { createFileRoute } from "@tanstack/react-router";
import { authorizeContentServiceRequest } from "@bpf/content/content-service.server";

export const Route = createFileRoute("/api/internal/content/$operation")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const denied = authorizeContentServiceRequest(request);
        if (denied) return denied;

        if (params.operation === "page") {
          const slug = new URL(request.url).searchParams.get("slug");
          if (!slug) return Response.json({ error: "Page address is required." }, { status: 400 });
          const { getPublishedPage } = await import("@bpf/content/content-store.server");
          return Response.json(await getPublishedPage(slug));
        }

        if (params.operation === "navigation") {
          const { getPublishedNavigation } = await import("@bpf/content/content-store.server");
          return Response.json(await getPublishedNavigation());
        }

        if (params.operation === "image") {
          const { handlePublicContentImage } = await import("@bpf/content/published-image.server");
          return handlePublicContentImage(request);
        }

        return new Response(null, { status: 404 });
      },
    },
  },
});
