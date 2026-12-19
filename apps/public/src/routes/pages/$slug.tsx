import { createFileRoute } from "@tanstack/react-router";
import { ContentPage, contentHeadForLoader, loadPage } from "../../lib/page-route";

export const Route = createFileRoute("/pages/$slug")({
  loader: ({ context, params }) => loadPage(context.queryClient, `/pages/${params.slug}`),
  head: ({ loaderData }) => contentHeadForLoader(loaderData),
  component: function CustomPage() {
    const { slug } = Route.useParams();
    return <ContentPage slug={`/pages/${slug}`} />;
  },
});
