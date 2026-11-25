import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/admin/")({
  beforeLoad: () => {
    // Orders first: shipping is the day-to-day job.
    throw redirect({ to: "/admin/orders" });
  },
});
