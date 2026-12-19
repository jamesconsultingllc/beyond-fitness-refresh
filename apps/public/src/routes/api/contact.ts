import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/contact")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleContact } = await import("../../lib/contact.server");
        return handleContact(request);
      },
    },
  },
});
