import { z } from "zod";
import { scriptures, site, trainingPricing } from "@bpf/shared/site";

export const MAX_PAGE_SECTIONS = 30;
export const RESERVED_PAGE_PATHS = [
  "/",
  "/about",
  "/about-us",
  "/home-page",
  "/pricing",
  "/testimonials",
  "/gallery",
  "/shop",
  "/contact",
  "/contact-us",
  "/equipment",
  "/admin",
  "/api",
  "/checkout",
] as const;

export const safeHref = z
  .string()
  .trim()
  .max(2000)
  .refine(
    (value) =>
      // Reject ASCII control characters, spaces and backslashes before resolving preview links.
      // eslint-disable-next-line no-control-regex
      !/[\u0000-\u0020\\]/.test(value) &&
      (/^\/(?!\/)/.test(value) ||
        /^https:\/\//.test(value) ||
        /^mailto:/.test(value) ||
        /^tel:/.test(value)),
    "Use a page address beginning with /, or an https, mailto, or tel link.",
  );

/** An https address with a real host; the editor and API share this rule. */
export function isSecureImageUrl(value: string) {
  if (!value.startsWith("https://")) return false;
  try {
    return new URL(value).hostname.length > 0;
  } catch {
    return false;
  }
}

export const imageUseSchema = z.object({
  src: z
    .string()
    .trim()
    .min(1)
    .max(2000)
    .refine(
      (value) => isSecureImageUrl(value) || /^r2:[a-f0-9-]{36}\.(jpg|png|webp)$/.test(value),
      "Choose an uploaded photo or a secure https image.",
    ),
  alt: z.string().trim().max(300),
  fit: z.enum(["contain", "cover"]),
  focalX: z.number().min(0).max(100),
  focalY: z.number().min(0).max(100),
});
export type ImageUse = z.infer<typeof imageUseSchema>;

export const richTextSchema = z
  .array(
    z.object({
      type: z.enum(["paragraph", "subheading", "bullet", "numbered"]),
      children: z
        .array(
          z.object({
            text: z.string().max(16000),
            bold: z.boolean().optional(),
            italic: z.boolean().optional(),
            href: safeHref.optional(),
          }),
        )
        .max(500),
    }),
  )
  .max(100);
export type RichText = z.infer<typeof richTextSchema>;
export const layoutSchema = z.object({
  imageSide: z.enum(["left", "right"]).optional(),
  width: z.enum(["contained", "full"]).optional(),
  spacing: z.enum(["compact", "default", "generous"]).optional(),
});

const headerSection = z.object({
  id: z.string(),
  type: z.literal("header"),
  eyebrow: z.string().max(100),
  title: z.string().min(1).max(160),
  intro: z.string().max(3000),
});
const textSection = z.object({
  id: z.string(),
  type: z.literal("text"),
  heading: z.string().min(1).max(160),
  body: z.string().max(12000),
  richBody: richTextSchema.optional(),
});
const photoTextSection = z.object({
  id: z.string(),
  type: z.literal("photoText"),
  heading: z.string().min(1).max(160),
  body: z.string().max(12000),
  richBody: richTextSchema.optional(),
  image: imageUseSchema,
  buttonLabel: z.string().max(100),
  buttonHref: z.union([safeHref, z.literal("")]),
  secondaryLabel: z.string().max(100).optional(),
  secondaryHref: z.union([safeHref, z.literal("")]).optional(),
});
const trainersSection = z.object({
  id: z.string(),
  type: z.literal("trainers"),
  heading: z.string().min(1).max(160),
  trainers: z
    .array(
      z.object({
        name: z.string().min(1).max(160),
        role: z.string().max(200),
        bio: z.string().max(16000),
        richBio: richTextSchema.optional(),
        image: imageUseSchema,
      }),
    )
    .max(20),
});
const testimonialSchema = z.object({
  name: z.string().min(1).max(160),
  kind: z.string().max(160),
  quote: z.string().max(16000),
  videoId: z
    .string()
    .max(30)
    .regex(/^[A-Za-z0-9_-]*$/),
});
export type EditableTestimonial = z.infer<typeof testimonialSchema>;
const testimonialsSection = z.object({
  id: z.string(),
  type: z.literal("testimonials"),
  heading: z.string().min(1).max(160),
  stories: z.array(testimonialSchema).max(100),
});
const gallerySection = z.object({
  id: z.string(),
  type: z.literal("gallery"),
  groups: z
    .array(
      z.object({
        title: z.string().min(1).max(160),
        images: z.array(imageUseSchema).max(150),
      }),
    )
    .max(20),
});
const ctaSection = z.object({
  id: z.string(),
  type: z.literal("cta"),
  heading: z.string().min(1).max(160),
  text: z.string().max(3000),
  buttonLabel: z.string().min(1).max(100),
  buttonHref: safeHref,
});
const scriptureSection = z.object({
  id: z.string(),
  type: z.literal("scripture"),
  text: z.string().min(1).max(3000),
  reference: z.string().min(1).max(160),
});
const videoSection = z.object({
  id: z.string(),
  type: z.literal("video"),
  heading: z.string().min(1).max(160),
  youtubeId: z
    .string()
    .min(1)
    .max(30)
    .regex(/^[A-Za-z0-9_-]+$/),
});
const socialSection = z.object({
  id: z.string(),
  type: z.literal("social"),
  heading: z.string().min(1).max(160),
  text: z.string().max(5000),
  url: safeHref,
});
const homeHeroSection = z.object({
  id: z.string(),
  type: z.literal("homeHero"),
  eyebrow: z.string().max(100),
  title: z.string().min(1).max(160),
  accent: z.string().max(160),
  body: z.string().max(3000),
  image: imageUseSchema,
  primaryLabel: z.string().min(1).max(100),
  primaryHref: safeHref,
  secondaryLabel: z.string().min(1).max(100),
  secondaryHref: safeHref,
});
const offersSection = z.object({
  id: z.string(),
  type: z.literal("offers"),
  eyebrow: z.string().max(100),
  heading: z.string().min(1).max(160),
  offers: z
    .array(
      z.object({
        icon: z.enum(["certificate", "levels", "online", "groups"]),
        title: z.string().min(1).max(160),
        text: z.string().max(1000),
      }),
    )
    .max(12),
});
const documentsSection = z.object({
  id: z.string(),
  type: z.literal("documents"),
  heading: z.string().min(1).max(160),
  text: z.string().max(2000),
  documents: z.array(z.object({ label: z.string().min(1).max(160), href: safeHref })).max(12),
});
const pricingSection = z.object({
  id: z.string(),
  type: z.literal("pricing"),
  eyebrow: z.string().max(100),
  heading: z.string().min(1).max(160),
  documentLabel: z.string().min(1).max(100),
  documentHref: safeHref,
  singleSession: z.string().max(1000),
  packages: z
    .array(
      z.object({
        id: z.string().max(60),
        title: z.string().min(1).max(160),
        description: z.string().max(1000),
        costLabel: z.string().max(160),
        plans: z
          .array(
            z.object({
              sessions: z.number().int().min(1).max(100),
              frequency: z.string().max(100),
              halfHour: z.string().max(30),
              hour: z.string().max(30),
            }),
          )
          .max(30),
      }),
    )
    .max(12),
  notes: z.array(z.object({ title: z.string().max(160), text: z.string().max(1000) })).max(20),
});
const contactSection = z.object({
  id: z.string(),
  type: z.literal("contact"),
  formHeading: z.string().min(1).max(160),
  address: z.string().max(500),
  phone: z.string().max(50),
  email: z.string().email().max(200),
  hours: z.string().max(500),
});
const commerceSection = z.object({ id: z.string(), type: z.literal("commerce") });

export const sectionSchema = z
  .discriminatedUnion("type", [
    headerSection,
    textSection,
    photoTextSection,
    trainersSection,
    testimonialsSection,
    gallerySection,
    ctaSection,
    scriptureSection,
    videoSection,
    socialSection,
    homeHeroSection,
    offersSection,
    documentsSection,
    pricingSection,
    contactSection,
    commerceSection,
  ])
  .and(z.object({ layout: layoutSchema.optional() }));
export type ContentSection = z.infer<typeof sectionSchema>;
export type InsertableSectionType = Exclude<
  ContentSection["type"],
  "header" | "homeHero" | "contact" | "commerce"
>;

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a six-digit color, such as #E4A885.");
const fontName = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[A-Za-z0-9 -]+$/, "Use a font family name, not a URL or code.");

export const pageThemeSchema = z.object({
  background: hexColor,
  foreground: hexColor,
  card: hexColor,
  mutedForeground: hexColor,
  accent: hexColor,
  accentText: hexColor,
  bodyFont: fontName,
  headingFont: fontName,
});
export type PageTheme = z.infer<typeof pageThemeSchema>;
export const defaultPageTheme: PageTheme = {
  background: "#161613",
  foreground: "#f5f1ec",
  card: "#242420",
  mutedForeground: "#c3bdb6",
  accent: "#e4a885",
  accentText: "#15110d",
  bodyFont: "Manrope",
  headingFont: "Barlow Condensed",
};

export function contrastRatio(first: string, second: string) {
  const luminance = (hex: string) => {
    const channels = [1, 3, 5].map(
      (index) => Number.parseInt(hex.slice(index, index + 2), 16) / 255,
    );
    const linear = channels.map((value) =>
      value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
    );
    return 0.2126 * (linear[0] ?? 0) + 0.7152 * (linear[1] ?? 0) + 0.0722 * (linear[2] ?? 0);
  };
  const a = luminance(first);
  const b = luminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

export function themeContrastErrors(theme: PageTheme) {
  const checks: [string, string, string, number][] = [
    ["Page text", theme.background, theme.foreground, 4.5],
    ["Secondary text", theme.background, theme.mutedForeground, 4.5],
    ["Secondary text on cards", theme.card, theme.mutedForeground, 4.5],
    ["Card text", theme.card, theme.foreground, 4.5],
    ["Accent links", theme.background, theme.accent, 3],
    ["Button text", theme.accent, theme.accentText, 4.5],
  ];
  return checks
    .filter(
      ([, background, foreground, minimum]) => contrastRatio(background, foreground) < minimum,
    )
    .map(
      ([label, background, foreground, minimum]) =>
        `${label} needs ${minimum}:1 contrast; ${foreground} on ${background} is ${contrastRatio(background, foreground).toFixed(2)}:1.`,
    );
}

export function googleFontsUrl(theme?: PageTheme) {
  if (!theme) return null;
  const fonts = [...new Set([theme.bodyFont, theme.headingFont])].filter(
    (font) =>
      !["Arial", "Georgia", "Times New Roman", "Verdana", "Courier New", "system-ui"].includes(
        font,
      ),
  );
  if (!fonts.length) return null;
  const families = fonts
    .map((font) => `family=${encodeURIComponent(font)}:wght@400;600;700`)
    .join("&");
  return `https://fonts.googleapis.com/css2?${families}&display=swap`;
}

export const pageContentSchema = z.object({
  title: z.string().trim().min(1).max(160),
  slug: z
    .string()
    .trim()
    .regex(/^\/(?:(?:pages\/)?[a-z0-9]+(?:-[a-z0-9]+)*)?$/)
    .max(180),
  description: z.string().trim().min(1).max(300),
  navigation: z.boolean(),
  theme: pageThemeSchema.optional(),
  sections: z.array(sectionSchema).min(1).max(MAX_PAGE_SECTIONS),
});
export type PageContent = z.infer<typeof pageContentSchema>;

export type PageSummary = {
  id: string;
  title: string;
  slug: string;
  existing: boolean;
  hasDraft: boolean;
  draftRevision: number;
  liveVersion: number;
  updatedAt: string | null;
};
export type PageVersion = {
  version: number;
  publishedAt: string;
  publishedBy: string;
  live: boolean;
};
export type EditorPayload = {
  page: PageSummary;
  content: PageContent;
  draftContent: PageContent | null;
  versions: PageVersion[];
  user: string;
  liveContent?: PageContent | null;
};

export const sectionLabels: Record<ContentSection["type"], string> = {
  header: "Page header",
  text: "Text",
  photoText: "Photo with text",
  trainers: "Trainer cards",
  testimonials: "Testimonials",
  gallery: "Gallery",
  cta: "Call to action",
  scripture: "Scripture",
  video: "Video",
  social: "Social post",
  homeHero: "Home welcome",
  offers: "What we offer",
  documents: "Documents",
  pricing: "Pricing",
  contact: "Contact form and details",
  commerce: "Store products and checkout",
};

export function validatePageContent(content: unknown, existing = false) {
  const parsed = pageContentSchema.parse(content);
  if (parsed.theme) {
    const contrastErrors = themeContrastErrors(parsed.theme);
    if (contrastErrors.length) throw new Error(contrastErrors.join(" "));
  }
  if (
    existing &&
    !RESERVED_PAGE_PATHS.includes(parsed.slug as (typeof RESERVED_PAGE_PATHS)[number])
  ) {
    throw new Error("This existing page has an invalid address.");
  }
  if (!existing) {
    if (!parsed.slug.startsWith("/pages/"))
      throw new Error("New page addresses must begin /pages/.");
    const leaf = parsed.slug.slice("/pages/".length);
    if (!leaf || RESERVED_PAGE_PATHS.some((path) => path === parsed.slug)) {
      throw new Error("That page address is already reserved.");
    }
  }
  const headers = parsed.sections.filter(
    (section) => section.type === "header" || section.type === "homeHero",
  );
  if (headers.length !== 1 || !["header", "homeHero"].includes(parsed.sections[0]?.type ?? "")) {
    throw new Error("Keep one page heading at the top so visitors can identify the page.");
  }
  const ids = parsed.sections.map((section) => section.id);
  const commerce = parsed.sections.filter((section) => section.type === "commerce");
  if (parsed.slug === "/shop" && (commerce.length !== 1 || parsed.sections[1]?.type !== "commerce"))
    throw new Error("The protected store stays immediately below the page heading.");
  if (parsed.slug !== "/shop" && commerce.length)
    throw new Error("Store products are only available on Shop.");
  if (new Set(ids).size !== ids.length) throw new Error("Section IDs must be unique.");
  return parsed;
}

export function newSection(type: "header" | InsertableSectionType, id: string): ContentSection {
  const emptyImage: ImageUse = {
    src: "https://img1.wsimg.com/isteam/ip/29020586-335f-44e1-834a-ec220d0bf812/Fitness%20Studio%20(2).jpg/:/rs=w:1400",
    alt: "Beyond Physical Fitness training studio",
    fit: "cover",
    focalX: 50,
    focalY: 50,
  };
  switch (type) {
    case "header":
      return { id, type, eyebrow: "Beyond Physical Fitness", title: "Page title", intro: "" };
    case "text":
      return { id, type, heading: "Section heading", body: "" };
    case "photoText":
      return {
        id,
        type,
        heading: "Section heading",
        body: "",
        image: emptyImage,
        buttonLabel: "",
        buttonHref: "",
      };
    case "trainers":
      return { id, type, heading: "Meet the trainers", trainers: [] };
    case "testimonials":
      return { id, type, heading: "Testimonials", stories: [] };
    case "gallery":
      return { id, type, groups: [] };
    case "cta":
      return {
        id,
        type,
        heading: "Ready to get started?",
        text: "",
        buttonLabel: "Contact us",
        buttonHref: "/contact",
      };
    case "scripture":
      return { id, type, ...scriptures.home };
    case "video":
      return { id, type, heading: "Why train with us", youtubeId: site.whyTrainVideo };
    case "social":
      return {
        id,
        type,
        heading: "Read about us",
        text: site.shoutOut.text,
        url: site.shoutOut.url,
      };
    case "offers":
      return {
        id,
        type,
        eyebrow: "What we offer",
        heading: "Training built around you",
        offers: [
          { icon: "certificate", title: "Certified trainers", text: "" },
          { icon: "levels", title: "All fitness levels", text: "" },
          { icon: "online", title: "Online and in person training", text: "" },
          { icon: "groups", title: "Senior and group discounts", text: "" },
        ],
      };
    case "documents":
      return {
        id,
        type,
        heading: "Personal training documents",
        text: "Complete these documents before your first session.",
        documents: [
          { label: "Liability waiver (PDF)", href: site.waiver },
          { label: "BPF application (PDF)", href: site.intake },
        ],
      };
    case "pricing":
      return sectionSchema.parse({
        id,
        type,
        eyebrow: "Personal training",
        heading: "Find your fit",
        documentLabel: "Price packages (PDF)",
        documentHref: site.packages,
        singleSession: trainingPricing.singleSession,
        packages: trainingPricing.packages,
        notes: trainingPricing.notes,
      });
  }
}
