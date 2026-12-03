import { createServerFn } from "@tanstack/react-start";
import { queryOptions } from "@tanstack/react-query";
import { setResponseHeader } from "@tanstack/react-start/server";

export const getPublishedPage = createServerFn({ method: "GET" })
  .inputValidator((input: { slug: string }) => input)
  .handler(async ({ data }) => {
    const { getPublishedPage: readPage } = await import("./content-store.server");
    const result = await readPage(data.slug);
    setResponseHeader("cache-control", "public, max-age=0, must-revalidate");
    if (result) setResponseHeader("x-content-version", String(result.version));
    return result;
  });

export const getPublishedNavigation = createServerFn({ method: "GET" }).handler(async () => {
  const { getPublishedNavigation: readNavigation } = await import("./content-store.server");
  return readNavigation();
});

export const pageQueryOptions = (slug: string) =>
  queryOptions({
    queryKey: ["published-page", slug],
    queryFn: () => getPublishedPage({ data: { slug } }),
  });

export const navigationQueryOptions = () =>
  queryOptions({ queryKey: ["published-navigation"], queryFn: () => getPublishedNavigation() });
