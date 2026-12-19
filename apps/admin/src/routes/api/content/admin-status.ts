import { createFileRoute } from "@tanstack/react-router";
import { adminStatus } from "../../../lib/admin-status.server";

export const Route = createFileRoute("/api/content/admin-status")({
  server: {
    handlers: { GET: ({ request }) => adminStatus(request) },
  },
});
