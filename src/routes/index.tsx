import { createFileRoute, Link } from "@tanstack/react-router";
import { Download, Dumbbell, GraduationCap, Laptop, Users } from "lucide-react";
import { site } from "@/lib/site";
import { Scripture } from "@/components/Scripture";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Beyond Physical Fitness | Personal Training in Dallas, TX" },
      {
        name: "description",
        content:
          "On-demand workouts and certified personal trainers with kinesiology degrees. Fitness for all levels, online training, senior and group discounts.",
      },
      {
        property: "og:title",
        content: "Beyond Physical Fitness | Personal Training in Dallas, TX",
      },
      {
        property: "og:description",
        content:
          "On-demand workouts and certified personal trainers with kinesiology degrees. Fitness for all levels, online training, senior and group discounts.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const offers = [
  {
    icon: GraduationCap,
    title: "Certified trainers",
    text: "Personal trainers with kinesiology degrees.",
  },
  {
    icon: Dumbbell,
    title: "All fitness levels",
    text: "From first-timers to athletes, youth to seniors.",
  },
  {
    icon: Laptop,
    title: "Online & in person training",
    text: "On-demand workouts — whenever, wherever.",
  },
  { icon: Users, title: "Senior & group discounts", text: "Train together and save." },
];

function Index() {
  return (
    <>
      <section className="relative overflow-hidden">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-16 sm:px-6 md:py-24 lg:grid-cols-2">
          <div>
            <p className="eyebrow">Your body is a temple</p>
            <h1 className="mt-4 text-5xl font-bold uppercase md:text-7xl">
              On-demand workouts.{" "}
              <span className="text-copper-gradient">All packages & meal plans.</span>
            </h1>
            <p className="mt-6 max-w-xl text-lg text-muted-foreground">
              Physical, mental and spiritual health taken to the next level — with customized
              programs built around your goals since 2004.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a
                href={site.trainerize}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-copper"
              >
                Start training<span className="sr-only"> on Trainerize (opens in new tab)</span>
              </a>
              <a
                href={site.nutrition}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-outline"
              >
                Shop nutrition<span className="sr-only"> on Herbalife (opens in new tab)</span>
              </a>
            </div>
          </div>
          <div className="relative mx-auto w-full max-w-lg">
            <img
              src={site.logo}
              alt="Beyond Physical Fitness emblem, established 2004"
              className="relative aspect-square w-full rounded-full object-cover shadow-copper"
            />
          </div>
        </div>
      </section>

      <section aria-labelledby="offer" className="border-y border-border bg-accent">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
          <p className="eyebrow">What we offer</p>
          <h2 id="offer" className="mt-3 text-4xl font-bold uppercase md:text-5xl">
            Training built around you
          </h2>
          <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {offers.map((o) => (
              <li key={o.title} className="rounded-xl border border-border bg-card p-6">
                <o.icon className="size-8 text-copper" aria-hidden="true" />
                <h3 className="mt-4 text-2xl font-bold uppercase">{o.title}</h3>
                <p className="mt-2 text-muted-foreground">{o.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-20 sm:px-6 lg:grid-cols-2">
        <img
          src={site.studio}
          alt="The Beyond Physical Fitness weight-lifting studio"
          className="aspect-[4/3] w-full rounded-xl object-cover"
        />
        <div>
          <h2 className="text-4xl font-bold uppercase md:text-5xl">
            Programs that move you forward
          </h2>
          <p className="mt-5 text-lg text-muted-foreground">
            Our dynamic workout programs are customized to each client's needs and goals and often
            include nutritional guidance, accountability, cardio assignments, strength and core
            training, flexibility, range of motion improvement, fitness boxing and more.
          </p>
          <p className="mt-5 font-semibold">Want to know more about our trainers and packages?</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link to="/about" className="btn-outline">
              Meet the trainers
            </Link>
            <Link to="/pricing" className="btn-copper">
              View pricing & packages
            </Link>
          </div>
        </div>
      </section>
      <section aria-labelledby="docs" className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="rounded-2xl border border-border bg-card p-8 md:p-12">
          <h2 id="docs" className="text-3xl font-bold uppercase md:text-4xl">
            Personal training documents
          </h2>
          <p className="mt-2 text-muted-foreground">
            Open these PDFs in a new tab to download or print, then complete and bring them to your
            first session.
          </p>
          <ul className="mt-6 flex flex-wrap gap-3">
            <li>
              <a
                href={site.waiver}
                className="btn-outline"
                target="_blank"
                rel="noopener noreferrer"
              >
                <Download className="size-4" aria-hidden="true" /> Liability waiver (PDF)
                <span className="sr-only"> (opens in new tab)</span>
              </a>
            </li>
            <li>
              <a
                href={site.intake}
                className="btn-outline"
                target="_blank"
                rel="noopener noreferrer"
              >
                <Download className="size-4" aria-hidden="true" /> BPF application (PDF)
                <span className="sr-only"> (opens in new tab)</span>
              </a>
            </li>
          </ul>
        </div>
      </section>
      <Scripture page="home" />
    </>
  );
}
