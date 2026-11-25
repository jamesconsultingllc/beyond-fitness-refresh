import { createFileRoute } from "@tanstack/react-router";
import { PageHero } from "@/components/PageHero";
import { TestimonialCard } from "@/components/TestimonialCard";
import { Scripture } from "@/components/Scripture";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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

function StoryGrid({ stories }: { stories: ClientTestimonial[] }) {
  return (
    <ul
      className={
        stories.some((story) => story.id)
          ? "grid items-start gap-8 md:grid-cols-2 lg:grid-cols-3"
          : // Written stories vary in length: columns keep the cards packed.
            "columns-1 gap-8 md:columns-2 lg:columns-3"
      }
    >
      {stories.map((story) => (
        <li key={story.name} className="mb-8 break-inside-avoid">
          <TestimonialCard testimonial={story} />
        </li>
      ))}
    </ul>
  );
}

const tabs = [
  { value: "videos", tab: "Videos", label: "Client videos", stories: testimonials },
  { value: "written", tab: "Written", label: "Written testimonials", stories: writtenStories },
] as const;

function Testimonials() {
  return (
    <>
      <PageHero
        eyebrow="Real people, real results"
        title="Testimonials"
        intro="Hear from clients who trained with us in person and on demand. Watch their videos or read their stories."
      />
      <Tabs defaultValue="videos" className="mx-auto max-w-7xl px-4 pt-12 sm:px-6">
        <TabsList aria-label="Testimonials" className="mb-8 flex h-auto w-full sm:inline-flex sm:w-auto">
          {tabs.map((tab) => (
            <TabsTrigger
              key={tab.value}
              value={tab.value}
              className="min-h-11 flex-1 px-6 text-base sm:flex-none"
            >
              {tab.tab}
              <span className="ml-2 text-muted-foreground">({tab.stories.length})</span>
            </TabsTrigger>
          ))}
        </TabsList>
        {tabs.map((tab) => (
          <TabsContent key={tab.value} value={tab.value} className="mt-0">
            <h2 className="sr-only">{tab.label}</h2>
            <StoryGrid stories={tab.stories} />
          </TabsContent>
        ))}
      </Tabs>
      <div className="mt-10 text-center">
        <a href={site.trainerize} target="_blank" rel="noopener noreferrer" className="btn-copper">
          Subscribe now<span className="sr-only"> on Trainerize (opens in new tab)</span>
        </a>
      </div>
      <Scripture page="testimonials" />
    </>
  );
}
