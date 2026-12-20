import {
  aboutContent,
  equipment,
  galleryGroups,
  site,
  testimonials,
  trainingPricing,
  writtenStories,
} from "@bpf/shared/site";
import type { ImageUse, PageContent } from "./content";

const image = (src: string, alt: string, fit: ImageUse["fit"] = "cover"): ImageUse => ({
  src,
  alt,
  fit,
  focalX: 50,
  focalY: 50,
});

const videoStories = testimonials.map((story) => ({
  name: story.name,
  kind: story.kind,
  quote: story.quote ?? "",
  videoId: story.id ?? "",
}));
const allStories = [
  ...videoStories,
  ...writtenStories
    .filter((written) => !testimonials.some((video) => video.name === written.name))
    .map((story) => ({
      name: story.name,
      kind: story.kind,
      quote: story.quote ?? "",
      videoId: story.relatedVideoId ?? "",
    })),
];

export const seedPages: Record<string, PageContent> = {
  shop: {
    title: "Shop",
    slug: "/shop",
    description: "Shop Beyond Physical Fitness gear and nutrition products.",
    navigation: false,
    sections: [
      {
        id: "shop-header",
        type: "header",
        eyebrow: "Shop",
        title: "The BPF store",
        intro: "Gear and essentials to fuel your training.",
      },
      { id: "shop-products", type: "commerce" },
    ],
  },
  home: {
    title: "Home",
    slug: "/",
    description:
      "On-demand workouts and certified personal trainers with kinesiology degrees. Fitness for all levels, online training, senior and group discounts.",
    navigation: true,
    sections: [
      {
        id: "home-welcome",
        type: "homeHero",
        eyebrow: "Your body is a temple",
        title: "On-demand workouts.",
        accent: "All packages & meal plans.",
        body: "Physical, mental and spiritual health taken to the next level — with customized programs built around your goals since 2004.",
        image: image(site.logo, "Beyond Physical Fitness emblem, established 2004"),
        primaryLabel: "Start training",
        primaryHref: site.trainerize,
        secondaryLabel: "Shop nutrition",
        secondaryHref: site.nutrition,
      },
      {
        id: "home-offers",
        type: "offers",
        eyebrow: "What we offer",
        heading: "Training built around you",
        offers: [
          {
            icon: "certificate",
            title: "Certified trainers",
            text: "Personal trainers with kinesiology degrees.",
          },
          {
            icon: "levels",
            title: "All fitness levels",
            text: "From first-timers to athletes, youth to seniors.",
          },
          {
            icon: "online",
            title: "Online & in person training",
            text: "On-demand workouts — whenever, wherever.",
          },
          { icon: "groups", title: "Senior & group discounts", text: "Train together and save." },
        ],
      },
      {
        id: "home-programs",
        type: "photoText",
        heading: "Programs that move you forward",
        body: "Our dynamic workout programs are customized to each client's needs and goals and often include nutritional guidance, accountability, cardio assignments, strength and core training, flexibility, range of motion improvement, fitness boxing and more.\n\nWant to know more about our trainers and packages?",
        image: image(site.studio, "The Beyond Physical Fitness weight-lifting studio"),
        buttonLabel: "Meet the trainers",
        buttonHref: "/about",
        secondaryLabel: "View pricing & packages",
        secondaryHref: "/pricing",
      },
      {
        id: "home-documents",
        type: "documents",
        heading: "Personal training documents",
        text: "Open these PDFs in a new tab to download or print, then complete and bring them to your first session.",
        documents: [
          { label: "Liability waiver (PDF)", href: site.waiver },
          { label: "BPF application (PDF)", href: site.intake },
        ],
      },
      {
        id: "home-scripture",
        type: "scripture",
        text: "I can do all things through Christ who strengthens me.",
        reference: "Philippians 4:13",
      },
    ],
  },
  about: {
    title: "About us",
    slug: "/about",
    description:
      "Founded in 2004 by Natasha Renette, Beyond Physical Fitness merges mental toughness and holistic wellness with professional fitness.",
    navigation: true,
    sections: [
      { id: "about-header", type: "header", eyebrow: "Est. 2004", title: "About us", intro: "" },
      {
        id: "about-mission",
        type: "photoText",
        heading: "Our mission",
        body: aboutContent.mission,
        image: image(site.aboutHero, "Beyond Physical Fitness training environment", "contain"),
        buttonLabel: "",
        buttonHref: "",
      },
      {
        id: "about-trainers",
        type: "trainers",
        heading: "Meet the trainers",
        trainers: aboutContent.trainers.map((trainer) => ({
          name: trainer.name,
          role: trainer.role,
          bio: trainer.bio.join("\n\n"),
          image: image(trainer.img, `Portrait of ${trainer.name}`, "contain"),
        })),
      },
      {
        id: "about-video",
        type: "video",
        heading: "Why Train With Us",
        youtubeId: site.whyTrainVideo,
      },
      {
        id: "about-social",
        type: "social",
        heading: "Read about us!",
        text: site.shoutOut.text,
        url: site.shoutOut.url,
      },
      {
        id: "about-scripture",
        type: "scripture",
        text: "Train yourself to be godly. For physical training is of some value, but godliness has value for all things, holding promise for both the present life and also for the life to come.",
        reference: "I Timothy 4:7-8",
      },
    ],
  },
  testimonials: {
    title: "Testimonials",
    slug: "/testimonials",
    description:
      "Hear real clients share their personal training and on-demand workout results with Beyond Physical Fitness.",
    navigation: true,
    sections: [
      {
        id: "testimonials-header",
        type: "header",
        eyebrow: "Real people, real results",
        title: "Testimonials",
        intro:
          "Hear from clients who trained with us in person and on demand. Watch their videos or read their stories.",
      },
      {
        id: "testimonials-stories",
        type: "testimonials",
        heading: "Client testimonials",
        stories: allStories,
      },
      {
        id: "testimonials-cta",
        type: "cta",
        heading: "Ready to start your own story?",
        text: "",
        buttonLabel: "Subscribe now",
        buttonHref: site.trainerize,
      },
      {
        id: "testimonials-scripture",
        type: "scripture",
        text: "Or do you not know that your body is a temple of the Holy Spirit who is in you, whom you have from God, and that you are not your own? For you have been bought with a price: therefore glorify God in your body.",
        reference: "I Corinthians 6:19-20",
      },
    ],
  },
  gallery: {
    title: "Gallery",
    slug: "/gallery",
    description: "Client transformations and training moments from Beyond Physical Fitness.",
    navigation: true,
    sections: [
      {
        id: "gallery-header",
        type: "header",
        eyebrow: "Gallery",
        title: "Our fitness family",
        intro:
          "The results, the community, and the trainers. Swipe, scroll, or use the arrows to explore each collection. Select a photo to enlarge it.",
      },
      {
        id: "gallery-collections",
        type: "gallery",
        groups: galleryGroups.map((group) => ({
          title: group.title,
          images: group.images.map((photo) => image(photo.src, photo.alt, "contain")),
        })),
      },
      {
        id: "gallery-scripture",
        type: "scripture",
        text: "Do you not know that those who run in a race all run, but only one receives the prize? Run in such a way that you may win.",
        reference: "I Corinthians 9:24",
      },
    ],
  },
  pricing: {
    title: "Pricing",
    slug: "/pricing",
    description:
      "Compare individual, partner and group personal training prices for 30-minute and one-hour sessions, plus consultations and youth and senior discounts.",
    navigation: true,
    sections: [
      {
        id: "pricing-header",
        type: "header",
        eyebrow: "Invest in yourself",
        title: "Training & pricing",
        intro:
          "Choose individual attention, a training partner or the energy of a group. Compare monthly packages for 30-minute and one-hour sessions.",
      },
      {
        id: "pricing-packages",
        type: "pricing",
        eyebrow: "Personal training",
        heading: "Find your fit",
        documentLabel: "Price packages (PDF)",
        documentHref: site.packages,
        singleSession: trainingPricing.singleSession,
        packages: trainingPricing.packages,
        notes: trainingPricing.notes,
      },
      {
        id: "pricing-cta",
        type: "cta",
        heading: "Ready to get started?",
        text: "Training is by appointment. Get in touch to choose the right package for your goals.",
        buttonLabel: "Contact us",
        buttonHref: "/contact",
      },
    ],
  },
  contact: {
    title: "Contact us",
    slug: "/contact",
    description:
      "Reach Beyond Physical Fitness in Duncanville, TX. Call 214-455-7851 or send a message — training by appointment.",
    navigation: true,
    sections: [
      {
        id: "contact-header",
        type: "header",
        eyebrow: "Get in touch",
        title: "Contact us",
        intro: "Training is by appointment. Drop us a line and we'll get back to you.",
      },
      {
        id: "contact-details",
        type: "contact",
        formHeading: "Drop us a line",
        address: site.address,
        phone: site.phone,
        email: site.email,
        hours: "By appointment",
      },
    ],
  },
  equipment: {
    title: "Recommended Equipment",
    slug: "/equipment",
    description: equipment.intro,
    navigation: false,
    sections: [
      {
        id: "equipment-header",
        type: "header",
        eyebrow: "Build your home gym",
        title: equipment.title,
        intro: equipment.intro,
      },
      {
        id: "equipment-cta",
        type: "cta",
        heading: "Everything you need to begin",
        text: "",
        buttonLabel: "BPF Starter Bundle",
        buttonHref: site.equipmentBundle,
      },
      {
        id: "equipment-gallery",
        type: "gallery",
        groups: [
          {
            title: equipment.galleryTitle,
            images: equipment.images.map((photo) => image(photo.src, photo.alt, "contain")),
          },
        ],
      },
    ],
  },
};

export const seedPageIds = Object.keys(seedPages);
export function seedForPage(id: string) {
  return seedPages[id];
}
export function seedForPath(path: string) {
  return Object.entries(seedPages).find(([, page]) => page.slug === path)?.[0];
}

type NavigationItem = { title: string; slug: string };
const navigationOrder = ["/", "/about", "/pricing", "/testimonials", "/gallery", "/contact"];

/** Core pages in site order with Shop before Contact, followed by custom pages. */
export function orderNavigation(pages: NavigationItem[]) {
  const bySlug = new Map(pages.map((page) => [page.slug, page]));
  const ordered = navigationOrder
    .map((slug) => bySlug.get(slug))
    .filter((page): page is NavigationItem => Boolean(page));
  ordered.splice(5, 0, { title: "Shop", slug: "/shop" });
  return [...ordered, ...pages.filter((page) => page.slug.startsWith("/pages/"))];
}

/** Navigation for the built-in pages, used whenever published navigation can't be read. */
export function defaultNavigation() {
  return orderNavigation(Object.values(seedPages).map(({ title, slug }) => ({ title, slug })));
}
