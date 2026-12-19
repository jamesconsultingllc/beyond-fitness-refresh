import { createFileRoute } from "@tanstack/react-router";
import { ContentPage, contentHeadForLoader, loadPage } from "../lib/page-route";

export const Route = createFileRoute("/")({
  loader: ({ context }) => loadPage(context.queryClient, "/"),
  head: ({ loaderData }) => contentHeadForLoader(loaderData),
  component: () => <ContentPage slug="/" />,
});
