import { createFileRoute } from "@tanstack/react-router";
import { ContentPage, contentHeadForLoader, loadPage } from "../lib/page-route";

export const Route = createFileRoute("/testimonials")({
  loader: ({ context }) => loadPage(context.queryClient, "/testimonials"),
  head: ({ loaderData }) => contentHeadForLoader(loaderData),
  component: () => <ContentPage slug="/testimonials" />,
});
