import { createFileRoute } from "@tanstack/react-router";
import { ContentPage, contentHeadForLoader, loadPage } from "../lib/page-route";

export const Route = createFileRoute("/equipment")({
  loader: ({ context }) => loadPage(context.queryClient, "/equipment"),
  head: ({ loaderData }) => contentHeadForLoader(loaderData),
  component: () => <ContentPage slug="/equipment" />,
});
