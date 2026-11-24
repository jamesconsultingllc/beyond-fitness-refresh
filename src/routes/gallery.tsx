import { createFileRoute } from "@tanstack/react-router";
import { PageHero } from "@/components/PageHero";
import { gallery } from "@/lib/site";

export const Route = createFileRoute("/gallery")({
  head: () => ({ meta: [ { title: "Gallery | Beyond Physical Fitness" }, { name: "description", content: "Client transformations and training moments from Beyond Physical Fitness." }, { property: "og:title", content: "Gallery | Beyond Physical Fitness" }, { property: "og:description", content: "Client transformations and training moments from Beyond Physical Fitness." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" } ] }),
  component: Gallery,
});

function Gallery() {
  return (
    <>
      <PageHero eyebrow="Gallery" title="The results" intro="Transformations earned one session at a time." />
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
        <ul className="columns-1 gap-5 sm:columns-2 lg:columns-3">
          {gallery.map((g) => (
            <li key={g.src} className="mb-5 break-inside-avoid overflow-hidden rounded-xl border border-border">
              <img src={g.src} alt={g.alt} loading="lazy" className="w-full" />
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
