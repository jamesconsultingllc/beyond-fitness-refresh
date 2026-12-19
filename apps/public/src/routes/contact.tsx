import { createFileRoute } from "@tanstack/react-router";
import { ContentPage, contentHeadForLoader, loadPage } from "../lib/page-route";

export const Route = createFileRoute("/contact")({
  loader: ({ context }) => loadPage(context.queryClient, "/contact"),
  head: ({ loaderData }) => contentHeadForLoader(loaderData),
  component: () => <ContentPage slug="/contact" />,
});
