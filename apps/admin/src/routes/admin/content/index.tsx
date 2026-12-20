import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { FilePlus2, History, Pencil } from "lucide-react";
import { fetchContentPages } from "../../../lib/content-api";

export const Route = createFileRoute("/admin/content/")({
  head: () => ({
    meta: [
      { title: "Website content | Beyond Physical Fitness" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "description", content: "Edit, preview, and publish website pages." },
      { property: "og:title", content: "Website content | Beyond Physical Fitness" },
      { property: "og:description", content: "Private website content editor." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ContentDashboard,
});

function ContentDashboard() {
  const { data, error, isLoading, refetch } = useQuery({
    queryKey: ["admin-content"],
    queryFn: fetchContentPages,
  });
  return (
    <section aria-labelledby="content-heading">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">Website content</p>
          <h1 id="content-heading" className="mt-2 text-4xl font-bold uppercase">
            Your pages
          </h1>
          <p className="mt-2 max-w-2xl text-muted-foreground">
            Select a page to edit it visually. Saving a draft never changes the public site.
          </p>
        </div>
        <Link to="/admin/content/new" className="btn-copper">
          <FilePlus2 className="size-4" aria-hidden="true" /> Create page
        </Link>
      </div>
      <div aria-live="polite" className="mt-5">
        {isLoading && <p>Loading pages…</p>}
        {error && (
          <div role="alert" className="rounded-md border border-destructive p-4">
            <p>{error.message}</p>
            <button type="button" className="btn-outline mt-4" onClick={() => void refetch()}>
              Try again
            </button>
          </div>
        )}
      </div>
      {data && (
        <ul className="mt-8 grid gap-4">
          {data.pages.map((page) => (
            <li key={page.id} className="rounded-xl border border-border bg-card p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h2 className="text-2xl font-bold uppercase">{page.title}</h2>
                  <p className="mt-1 text-sm text-muted-foreground">{page.slug}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <span className="rounded-full border border-border px-3 py-1 text-sm">
                      {page.liveVersion ? `Version ${page.liveVersion} published` : "Not published"}
                    </span>
                    {page.hasDraft && (
                      <span className="rounded-full border border-copper px-3 py-1 text-sm text-copper">
                        Unpublished changes
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link
                    to="/admin/content/$pageId"
                    params={{ pageId: page.id }}
                    className="btn-copper !min-h-11 !px-4 text-sm"
                  >
                    <Pencil className="size-4" aria-hidden="true" /> Edit
                  </Link>
                  <Link
                    to="/admin/content/$pageId"
                    params={{ pageId: page.id }}
                    search={{ history: true }}
                    className="btn-outline !min-h-11 !px-4 text-sm"
                  >
                    <History className="size-4" aria-hidden="true" /> Version history
                  </Link>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
