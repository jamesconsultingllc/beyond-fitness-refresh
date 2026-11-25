import { createFileRoute } from "@tanstack/react-router";
import { PageHero } from "@/components/PageHero";
import { GalleryStrip } from "@/components/GalleryStrip";
import { equipment, site } from "@/lib/site";

export const Route = createFileRoute("/equipment")({
  head: () => ({
    meta: [
      { title: "Recommended Equipment | Beyond Physical Fitness" },
      { name: "description", content: equipment.intro },
      { property: "og:title", content: "Recommended Equipment | Beyond Physical Fitness" },
      { property: "og:description", content: equipment.intro },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Equipment,
});

function Equipment() {
  return (
    <>
      <PageHero eyebrow="Build your home gym" title={equipment.title} intro={equipment.intro} />
      <div className="mx-auto max-w-7xl px-4 pt-12 sm:px-6">
        <a
          href={site.equipmentBundle}
          target="_blank"
          rel="noopener noreferrer"
          className="btn-copper"
        >
          BPF Starter Bundle<span className="sr-only"> (opens in new tab)</span>
        </a>
        <GalleryStrip title={equipment.galleryTitle} images={equipment.images} />
      </div>
    </>
  );
}
