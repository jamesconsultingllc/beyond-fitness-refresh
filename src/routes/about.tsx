import { createFileRoute } from "@tanstack/react-router";
import { PageHero } from "@/components/PageHero";
import { site } from "@/lib/site";

export const Route = createFileRoute("/about")({
  head: () => ({ meta: [ { title: "About Us | Beyond Physical Fitness" }, { name: "description", content: "Founded in 2004 by Natasha Renette, Beyond Physical Fitness merges mental toughness and holistic wellness with professional fitness." }, { property: "og:title", content: "About Us | Beyond Physical Fitness" }, { property: "og:description", content: "Founded in 2004 by Natasha Renette, Beyond Physical Fitness merges mental toughness and holistic wellness with professional fitness." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" } ] }),
  component: About,
});

const trainers = [
  { name: "Natasha Renette", role: "Owner & CEO, Certified Personal Trainer", img: site.natasha,
    bio: "A sports lover who excelled in basketball, soccer, and track & field, Natasha received academic and basketball scholarships at Tyler Junior College and earned her Bachelor's in Kinesiology from the University of Texas at Arlington. Personal training since 2001, she holds her AFAA certification plus certificates in Midlife Fitness for Women, Injury Prevention & Exercise Progression, Metabolic Connection to Obesity, Multiple Client Training, Nutrition Fundamentals, Senior Fitness and more. She works with clients of all ages and around limitations, having had her own share of athletic injuries." },
  { name: 'DeQuinton "Q" Daniel', role: "Kinesiotherapist, CPT", img: site.q,
    bio: "A seasoned Kinesiotherapist at the Dallas VA Medical Center since 2008, Q specializes in rehabilitating veterans with complex physical and psychosocial conditions. He holds a B.S. in Kinesiology from the University of North Texas and is a Certified Personal Trainer, Master Fitness Specialist (Cooper Institute), and Kettlebell Certified (NETA), with advanced expertise in rehabilitation programs, weight management and fitness strategies." },
];

function About() {
  return (
    <>
      <PageHero eyebrow="Est. 2004" title="About us" />
      <section className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-20 sm:px-6 lg:grid-cols-2">
        <img src={site.aboutHero} alt="Beyond Physical Fitness training environment" className="aspect-[2/1] w-full rounded-xl object-cover" />
        <div>
          <h2 className="text-4xl font-bold uppercase">Our mission</h2>
          <p className="mt-5 text-lg text-muted-foreground">
            Beyond Physical Fitness is the beginning of taking physical, mental and spiritual health to the next level. We were founded on the belief that taking care of your body is pleasing in God's sight (1 Corinthians 6:19–20). Our goal is to merge mental toughness and holistic wellness with fitness at a professional level — in weight-lifting facilities free of needless distractions, with the one-on-one attention you need to reach your goals.
          </p>
        </div>
      </section>
      <section aria-labelledby="team" className="mx-auto max-w-7xl px-4 sm:px-6">
        <h2 id="team" className="text-4xl font-bold uppercase md:text-5xl">Meet the trainers</h2>
        <div className="mt-10 grid gap-8 md:grid-cols-2">
          {trainers.map((t) => (
            <article key={t.name} className="overflow-hidden rounded-xl border border-border bg-card">
              <img src={t.img} alt={`Portrait of ${t.name}`} className="aspect-[2/1] w-full object-cover" />
              <div className="p-6">
                <h3 className="text-3xl font-bold uppercase">{t.name}</h3>
                <p className="eyebrow mt-1">{t.role}</p>
                <p className="mt-4 text-muted-foreground">{t.bio}</p>
              </div>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}
