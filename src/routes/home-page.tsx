import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/home-page")({
  beforeLoad: () => {
    throw redirect({ to: "/", statusCode: 301 });
  },
});
