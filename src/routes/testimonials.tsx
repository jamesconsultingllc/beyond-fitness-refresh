import { createFileRoute } from "@tanstack/react-router";
import { useId, useState } from "react";
import { PageHero } from "@/components/PageHero";
import { TestimonialCard } from "@/components/TestimonialCard";
import { Scripture } from "@/components/Scripture";
import { TestimonialsCarousel } from "@/components/TestimonialsCarousel";
import { Button } from "@/components/ui/button";
import { site, testimonials, writtenStories, type ClientTestimonial } from "@/lib/site";

export const Route = createFileRoute("/testimonials")({
  head: () => ({
    meta: [
      { title: "Testimonials | Beyond Physical Fitness" },
      {
        name: "description",
        content:
          "Hear real clients share their personal training and on-demand workout results with Beyond Physical Fitness.",
      },
      { property: "og:title", content: "Testimonials | Beyond Physical Fitness" },
      {
        property: "og:description",
        content:
          "Hear real clients share their personal training and on-demand workout results with Beyond Physical Fitness.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Testimonials,
});

function TestimonialSection({ title, stories }: { title: string; stories: ClientTestimonial[] }) {
  const [view, setView] = useState<"carousel" | "all">("carousel");
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="mx-auto max-w-7xl px-4 pt-12 sm:px-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-5">
        <h2 id={headingId} className="text-3xl font-bold uppercase">
          {title}
        </h2>
        <Button
          variant="outline"
          className="min-h-11"
          aria-controls={`${headingId}-stories`}
          onClick={() => setView((current) => (current === "carousel" ? "all" : "carousel"))}
        >
          {view === "carousel" ? "Show all" : "Carousel view"}
        </Button>
      </div>
      <div id={`${headingId}-stories`}>
        {view === "carousel" ? (
          <TestimonialsCarousel title={title} stories={stories} />
        ) : (
          <ul
            className={
              stories.some((story) => story.id)
                ? "grid items-start gap-8 md:grid-cols-2 lg:grid-cols-3"
                : "columns-1 gap-8 md:columns-2 lg:columns-3"
            }
          >
            {stories.map((story) => (
              <li key={story.name} className="mb-8 break-inside-avoid">
                <TestimonialCard testimonial={story} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function Testimonials() {
  return (
    <>
      <PageHero
        eyebrow="Real people, real results"
        title="Testimonials"
        intro="Hear from clients who trained with us in person and on demand. Explore their videos and written stories below."
      />
      <TestimonialSection title="Client videos" stories={testimonials} />
      <TestimonialSection title="Written testimonials" stories={writtenStories} />
      <div className="mt-10 text-center">
        <a href={site.trainerize} target="_blank" rel="noopener noreferrer" className="btn-copper">
          Subscribe now<span className="sr-only"> on Trainerize (opens in new tab)</span>
        </a>
      </div>
      <Scripture page="testimonials" />
    </>
  );
}
