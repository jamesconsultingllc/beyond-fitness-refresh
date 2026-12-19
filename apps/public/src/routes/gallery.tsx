import { createFileRoute } from "@tanstack/react-router";
import { ContentPage, contentHeadForLoader, loadPage } from "../lib/page-route";

export const Route = createFileRoute("/gallery")({
  loader: ({ context }) => loadPage(context.queryClient, "/gallery"),
  head: ({ loaderData }) => contentHeadForLoader(loaderData),
  component: () => <ContentPage slug="/gallery" />,
});
