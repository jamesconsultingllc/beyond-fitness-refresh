import { useSuspenseQuery } from "@tanstack/react-query";
import { notFound } from "@tanstack/react-router";
import type { QueryClient } from "@tanstack/react-query";
import { ContentRenderer } from "@bpf/ui/content/ContentRenderer";
import { googleFontsUrl, type PageContent } from "@bpf/content/content";
import { pageQueryOptions } from "./content.functions";
import { site } from "@bpf/shared/site";

export async function loadPage(queryClient: QueryClient, slug: string) {
  const result = await queryClient.ensureQueryData(pageQueryOptions(slug));
  if (!result) throw notFound();
  return result;
}

export function contentHead(content: PageContent) {
  const title =
    content.slug === "/"
      ? `${site.name} | Personal Training in Dallas, TX`
      : `${content.title} | ${site.name}`;
  const imageSection = content.sections.find(
    (section) => section.type === "homeHero" || section.type === "photoText",
  );
  const image =
    imageSection &&
    (imageSection.type === "homeHero" || imageSection.type === "photoText") &&
    imageSection.image.src.startsWith("https://")
      ? imageSection.image.src
      : null;
  const fontUrl = googleFontsUrl(content.theme);
  return {
    meta: [
      { title },
      { name: "description", content: content.description },
      { property: "og:title", content: title },
      { property: "og:description", content: content.description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: image ? "summary_large_image" : "summary" },
      ...(image
        ? [
            { property: "og:image", content: image },
            { name: "twitter:image", content: image },
          ]
        : []),
    ],
    links: fontUrl ? [{ rel: "stylesheet", href: fontUrl }] : [],
  };
}

export function contentHeadForLoader(data: { content: PageContent } | undefined) {
  if (data) return contentHead(data.content);
  return {
    meta: [
      { title: `Unavailable | ${site.name}` },
      { name: "description", content: "This page is unavailable." },
      { property: "og:title", content: `Unavailable | ${site.name}` },
      { property: "og:description", content: "This page is unavailable." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
    links: [],
  };
}

export function ContentPage({ slug }: { slug: string }) {
  const { data } = useSuspenseQuery(pageQueryOptions(slug));
  if (!data) return null;
  return <ContentRenderer content={data.content} />;
}
