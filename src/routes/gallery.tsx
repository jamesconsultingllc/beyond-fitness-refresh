import { createFileRoute } from "@tanstack/react-router";
import { PageHero } from "@/components/PageHero";
import { GalleryStrip } from "@/components/GalleryStrip";
import { Scripture } from "@/components/Scripture";
import { galleryGroups } from "@/lib/site";

export const Route = createFileRoute("/gallery")({
  head: () => ({
    meta: [
      { title: "Gallery | Beyond Physical Fitness" },
      {
        name: "description",
        content: "Client transformations and training moments from Beyond Physical Fitness.",
      },
      { property: "og:title", content: "Gallery | Beyond Physical Fitness" },
      {
        property: "og:description",
        content: "Client transformations and training moments from Beyond Physical Fitness.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Gallery,
});

function Gallery() {
  return (
    <>
      <PageHero
        eyebrow="Gallery"
        title="Our fitness family"
        intro="The results, the community, and the trainers. Swipe, scroll, or use the arrows to explore each collection. Select a photo to enlarge it."
      />
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        {galleryGroups.map((group) => (
          <GalleryStrip key={group.title} {...group} />
        ))}
      </div>
      <Scripture page="gallery" />
    </>
  );
}
