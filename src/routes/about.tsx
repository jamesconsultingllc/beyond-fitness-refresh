import { createFileRoute } from "@tanstack/react-router";
import { Play } from "lucide-react";
import { PageHero } from "@/components/PageHero";
import { Scripture } from "@/components/Scripture";
import { SocialPost } from "@/components/SocialPost";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { aboutContent, site } from "@/lib/site";

export const Route = createFileRoute("/about")({
  head: () => ({
    meta: [
      { title: "About Us | Beyond Physical Fitness" },
      {
        name: "description",
        content:
          "Founded in 2004 by Natasha Renette, Beyond Physical Fitness merges mental toughness and holistic wellness with professional fitness.",
      },
      { property: "og:title", content: "About Us | Beyond Physical Fitness" },
      {
        property: "og:description",
        content:
          "Founded in 2004 by Natasha Renette, Beyond Physical Fitness merges mental toughness and holistic wellness with professional fitness.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: About,
});

function About() {
  return (
    <>
      <PageHero eyebrow="Est. 2004" title="About us" />
      <section className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-20 sm:px-6 lg:grid-cols-2">
        <img
          src={site.aboutHero}
          alt="Beyond Physical Fitness training environment"
          className="h-auto w-full rounded-xl"
        />
        <div>
          <h2 className="text-4xl font-bold uppercase">Our mission</h2>
          <p className="mt-5 text-lg text-muted-foreground">{aboutContent.mission}</p>
        </div>
      </section>
      <section aria-labelledby="team" className="mx-auto max-w-7xl px-4 sm:px-6">
        <h2 id="team" className="text-4xl font-bold uppercase md:text-5xl">
          Meet the trainers
        </h2>
        <div className="mt-10 grid gap-8 md:grid-cols-2">
          {aboutContent.trainers.map((t) => (
            <article
              key={t.name}
              className="overflow-hidden rounded-xl border border-border bg-card"
            >
              <img src={t.img} alt={`Portrait of ${t.name}`} className="h-auto w-full" />
              <div className="p-6">
                <h3 className="text-3xl font-bold uppercase">{t.name}</h3>
                <p className="eyebrow mt-1">{t.role}</p>
                {t.bio.map((paragraph) => (
                  <p key={paragraph} className="mt-4 leading-relaxed text-muted-foreground">
                    {paragraph}
                  </p>
                ))}
              </div>
            </article>
          ))}
        </div>
      </section>
      <div className="mx-auto grid max-w-7xl gap-12 px-4 pt-20 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,550px)]">
        <div className="min-w-0 lg:flex lg:flex-col">
          <section aria-labelledby="why-train">
            <h2 id="why-train" className="text-4xl font-bold uppercase">
              Why train with us
            </h2>
            <Dialog>
              <DialogTrigger asChild>
                <Button
                  variant="ghost"
                  className="relative mt-8 block aspect-video h-auto w-full overflow-hidden rounded-xl border border-border p-0"
                  aria-label="Play Why Train With Us - Beyond Physical Fitness"
                >
                  <img
                    src={`https://i.ytimg.com/vi/${site.whyTrainVideo}/hqdefault.jpg`}
                    alt=""
                    loading="lazy"
                    width={480}
                    height={360}
                    className="size-full object-cover"
                  />
                  <span className="absolute inset-0 flex items-center justify-center bg-background/20">
                    <span className="flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground">
                      <Play className="size-6" aria-hidden="true" />
                    </span>
                  </span>
                </Button>
              </DialogTrigger>
              <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] max-w-4xl overflow-y-auto p-4 pt-12 sm:p-6 sm:pt-12">
                <DialogTitle className="text-3xl uppercase">Why train with us</DialogTitle>
                <DialogDescription>Beyond Physical Fitness</DialogDescription>
                <iframe
                  className="aspect-video w-full"
                  src={`https://www.youtube-nocookie.com/embed/${site.whyTrainVideo}?autoplay=1&cc_load_policy=1`}
                  title="Why Train With Us - Beyond Physical Fitness"
                  referrerPolicy="strict-origin-when-cross-origin"
                  allow="autoplay; encrypted-media; picture-in-picture"
                  allowFullScreen
                />
              </DialogContent>
            </Dialog>
            <a
              href={`https://www.youtube.com/watch?v=${site.whyTrainVideo}`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-block text-copper underline underline-offset-4"
            >
              Watch on YouTube<span className="sr-only"> (opens in new tab)</span>
            </a>
          </section>
          <section
            aria-labelledby="packages"
            className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-card px-4 py-3 lg:flex-1"
          >
            <div>
              <h2 id="packages" className="text-3xl font-bold uppercase">
                Price packages
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">BPF Price Packages (PDF)</p>
            </div>
            <a
              href={site.packages}
              className="btn-copper"
              aria-label="Download price packages (PDF)"
              download
            >
              Download (PDF)
            </a>
          </section>
        </div>
        <section aria-labelledby="read-about" className="min-w-0 lg:self-start">
          <h2 id="read-about" className="mb-8 text-4xl font-bold uppercase">
            Read about us!
          </h2>
          <div className="mx-auto w-full max-w-[550px]">
            <SocialPost {...site.shoutOut} />
          </div>
        </section>
      </div>
      <Scripture page="about" />
    </>
  );
}
