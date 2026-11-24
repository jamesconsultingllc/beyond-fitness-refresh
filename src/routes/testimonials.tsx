import { createFileRoute } from "@tanstack/react-router";
import { PageHero } from "@/components/PageHero";
import { site, testimonials } from "@/lib/site";

export const Route = createFileRoute("/testimonials")({
  head: () => ({ meta: [ { title: "Testimonials | Beyond Physical Fitness" }, { name: "description", content: "Hear real clients share their personal training and on-demand workout results with Beyond Physical Fitness." }, { property: "og:title", content: "Testimonials | Beyond Physical Fitness" }, { property: "og:description", content: "Hear real clients share their personal training and on-demand workout results with Beyond Physical Fitness." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" } ] }),
  component: Testimonials,
});

function Testimonials() {
  return (
    <>
      <PageHero eyebrow="Real people, real results" title="Testimonials" intro="Hear from clients who trained with us in person and on demand." />
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
        <ul className="grid gap-8 md:grid-cols-2 lg:grid-cols-3">
          {testimonials.map((t) => (
            <li key={t.id} className="overflow-hidden rounded-xl border border-border bg-card">
              <div className="aspect-video">
                <iframe
                  className="size-full"
                  src={`https://www.youtube-nocookie.com/embed/${t.id}`}
                  title={`${t.name} testimonial video`}
                  loading="lazy"
                  allow="accelerometer; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              </div>
              <div className="p-5">
                <h2 className="text-2xl font-bold uppercase">{t.name}</h2>
                <p className="text-sm text-muted-foreground">{t.kind}</p>
              </div>
            </li>
          ))}
        </ul>
        <div className="mt-14 text-center">
          <a href={site.trainerize} target="_blank" rel="noopener noreferrer" className="btn-copper">
            Subscribe now<span className="sr-only"> on Trainerize (opens in new tab)</span>
          </a>
        </div>
      </section>
    </>
  );
}
