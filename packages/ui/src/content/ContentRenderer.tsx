import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  ChevronDown,
  CircleCheck,
  Download,
  Dumbbell,
  ExternalLink,
  GraduationCap,
  Laptop,
  Play,
  Users,
} from "lucide-react";
import type { ContentSection, ImageUse, PageContent } from "@bpf/content/content";
import { googleFontsUrl, sectionLabels } from "@bpf/content/content";
import { site, trainingPricing, turnstileSiteKey } from "@bpf/shared/site";
import { GalleryStrip } from "../GalleryStrip";
import { useTurnstile } from "../hooks/use-turnstile";
import { PageHero } from "../PageHero";
import { SocialPost } from "../SocialPost";
import { TestimonialCard } from "../TestimonialCard";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "../ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";
import { RichBody } from "./RichBody";
import type { EditorSelection } from "@bpf/content/content-editing";
import {
  contactErrors,
  contactLimits,
  contactSchema,
  type ContactErrors,
} from "@bpf/shared/contact";

export type ImageMode = "live" | "draft";

export function contentImageUrl(image: ImageUse, mode: ImageMode) {
  if (!image.src.startsWith("r2:")) return image.src;
  const key = encodeURIComponent(image.src.slice(3));
  return mode === "draft"
    ? `${typeof window === "undefined" ? "" : window.location.origin}/api/admin/content/image?key=${key}`
    : `/api/content/image?key=${key}`;
}

function ContentImage({
  image,
  mode,
  className = "",
}: {
  image: ImageUse;
  mode: ImageMode;
  className?: string;
}) {
  return (
    <img
      src={contentImageUrl(image, mode)}
      alt={image.alt}
      className={`${image.fit === "cover" ? "object-cover" : "object-contain"} ${className}`}
      style={{ objectPosition: `${image.focalX}% ${image.focalY}%` }}
      loading="lazy"
      data-edit-field="image"
    />
  );
}

function ManagedLink({
  href,
  children,
  className,
  editField = "button",
}: {
  href: string;
  children: ReactNode;
  className: string;
  editField?: string;
}) {
  const external = /^https:\/\//.test(href);
  return (
    <a
      href={href}
      data-edit-field={editField}
      className={className}
      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
    >
      {children}
      {external && <span className="sr-only"> (opens in new tab)</span>}
    </a>
  );
}

function BuyLink({ href, product }: { href: string; product: string }) {
  return (
    <ManagedLink
      href={href}
      className="btn-copper !min-h-7 min-w-14 !rounded-lg !px-4 border border-foreground text-sm focus-visible:outline-foreground"
    >
      Buy<span className="sr-only"> {product} on Trainerize</span>
    </ManagedLink>
  );
}

function TextBody({ body }: { body: string }) {
  return body.split(/\n\s*\n/).map((paragraph, index) => (
    <p key={index} className="mt-4 whitespace-pre-line leading-relaxed text-muted-foreground">
      {paragraph}
    </p>
  ));
}

function VideoSection({ section }: { section: Extract<ContentSection, { type: "video" }> }) {
  return (
    <section
      aria-labelledby={`${section.id}-heading`}
      className="mx-auto max-w-4xl px-4 pt-20 sm:px-6"
    >
      <h2 id={`${section.id}-heading`} className="text-4xl font-bold uppercase">
        {section.heading}
      </h2>
      <Dialog>
        <DialogTrigger asChild>
          <Button
            variant="ghost"
            className="relative mt-8 block aspect-video h-auto w-full overflow-hidden rounded-xl border border-border p-0"
            aria-label={`Play ${section.heading} - Beyond Physical Fitness`}
          >
            <img
              src={`https://i.ytimg.com/vi/${section.youtubeId}/hqdefault.jpg`}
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
          <DialogTitle className="text-3xl uppercase">{section.heading}</DialogTitle>
          <DialogDescription>Beyond Physical Fitness</DialogDescription>
          <iframe
            className="aspect-video w-full"
            src={`https://www.youtube-nocookie.com/embed/${section.youtubeId}?autoplay=1&cc_load_policy=1`}
            title={`${section.heading} - Beyond Physical Fitness`}
            referrerPolicy="strict-origin-when-cross-origin"
            allow="autoplay; encrypted-media; picture-in-picture"
            allowFullScreen
          />
        </DialogContent>
      </Dialog>
      <a
        href={`https://www.youtube.com/watch?v=${section.youtubeId}`}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-2 inline-block text-copper underline underline-offset-4"
      >
        Watch on YouTube<span className="sr-only"> (opens in new tab)</span>
      </a>
    </section>
  );
}

const securityFailed =
  "The security check couldn't complete. Send again to retry it, or email us directly using the contact link.";
const securityPending =
  "Please wait for the security check above the Send button to finish, then send again.";

function ContactSection({
  section,
  mode,
}: {
  section: Extract<ContentSection, { type: "contact" }>;
  mode: ImageMode;
}) {
  const id = useId();
  const sending = useRef(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<ContactErrors>({});
  // The address we'll reply to; set once the message is sent, which replaces the form.
  const [sentFrom, setSentFrom] = useState<string | null>(null);
  const confirmation = useRef<HTMLHeadingElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const returning = useRef(false);
  const turnstile = useTurnstile({
    enabled: mode === "live" && sentFrom === null,
    siteKey: turnstileSiteKey,
    action: "contact",
  });
  // Announce the security check as it fails or recovers, not only when the visitor submits.
  useEffect(() => {
    if (turnstile.failed) setMessage(securityFailed);
    else if (turnstile.token) {
      setMessage((current) =>
        current === securityFailed || current === securityPending ? "" : current,
      );
    }
  }, [turnstile.failed, turnstile.token]);
  // Swapping the form and confirmation removes the focused button, so move focus with it.
  useEffect(() => {
    if (sentFrom !== null) {
      // The form is much taller than the confirmation, so on phones the page would otherwise
      // stay scrolled past it.
      confirmation.current?.focus({ preventScroll: true });
      confirmation.current?.scrollIntoView?.({ block: "center", behavior: "instant" });
    } else if (returning.current) nameInput.current?.focus();
    returning.current = sentFrom !== null;
  }, [sentFrom]);
  const field =
    "mt-2 block min-h-12 w-full rounded-md border border-input bg-background px-4 text-foreground placeholder:text-muted-foreground";
  const attributes = (name: keyof ContactErrors) => ({
    id: `${id}-${name}`,
    name,
    maxLength: contactLimits[name],
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": errors[name] ? `${id}-${name}-error` : undefined,
    onChange: () => setErrors((previous) => ({ ...previous, [name]: undefined })),
  });
  const error = (name: keyof ContactErrors) =>
    errors[name] && (
      <p id={`${id}-${name}-error`} className="mt-2 text-sm">
        {errors[name]}
      </p>
    );
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mode === "draft") {
      setMessage("Messages are not sent from the editor preview.");
      return;
    }
    if (sending.current) return;
    const form = event.currentTarget;
    const parsed = contactSchema.safeParse(Object.fromEntries(new FormData(form)));
    if (!parsed.success) {
      const nextErrors = contactErrors(parsed.error);
      setErrors(nextErrors);
      setMessage("Please check the form fields.");
      const firstName = Object.keys(nextErrors)[0];
      const first = firstName ? form.elements.namedItem(firstName) : null;
      if (first instanceof HTMLElement) first.focus();
      return;
    }
    if (!turnstile.token) {
      // Submitting after a failure restarts the check instead of requiring a page reload.
      if (turnstile.failed) turnstile.reset();
      setMessage(securityPending);
      return;
    }
    sending.current = true;
    setPending(true);
    setErrors({});
    setMessage("Sending your message...");
    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "content-type": "application/json", "cf-turnstile-response": turnstile.token },
        body: JSON.stringify(parsed.data),
        signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) {
        setMessage(
          response.status === 429
            ? "Too many messages. Please wait a minute and try again."
            : response.status === 403
              ? "We couldn't verify this message. Please complete the security check and send again."
              : response.status === 503
                ? "Message sending is unavailable. Please email us directly using the contact link."
                : "We couldn't confirm your message was sent. Please try again or email us directly using the contact link.",
        );
        return;
      }
      const result: unknown = await response.json();
      if (
        !result ||
        typeof result !== "object" ||
        !("success" in result) ||
        result.success !== true
      ) {
        throw new Error("Email acceptance was not confirmed.");
      }
      setMessage("");
      setSentFrom(parsed.data.email);
    } catch {
      setMessage(
        "We couldn't confirm your message was sent. Please try again or email us directly using the contact link.",
      );
    } finally {
      sending.current = false;
      setPending(false);
      turnstile.reset();
    }
  }
  return (
    <section className="mx-auto grid max-w-7xl gap-12 px-4 py-20 sm:px-6 lg:grid-cols-[3fr_2fr]">
      {sentFrom !== null ? (
        <div className="flex flex-col items-start justify-center rounded-xl border border-border bg-card p-6 md:p-8">
          <CircleCheck className="size-14 text-copper" aria-hidden="true" />
          <h2
            ref={confirmation}
            tabIndex={-1}
            aria-describedby={`${id}-sent`}
            className="mt-5 text-4xl font-bold uppercase"
          >
            Thanks for reaching out!
          </h2>
          <div id={`${id}-sent`} className="mt-3 space-y-2 text-lg">
            <p>We got your message and will be in touch with you soon.</p>
            <p className="text-muted-foreground">
              We'll reply to{" "}
              <span className="text-foreground [overflow-wrap:anywhere]">{sentFrom}</span>.
            </p>
          </div>
          <button type="button" onClick={() => setSentFrom(null)} className="btn-outline mt-8">
            Send another message
          </button>
        </div>
      ) : (
        <form
          onSubmit={submit}
          className="rounded-xl border border-border bg-card p-6 md:p-8"
          aria-labelledby={`${section.id}-form`}
        >
          <h2 id={`${section.id}-form`} className="text-3xl font-bold uppercase">
            {section.formHeading}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">Fields marked * are required.</p>
          <div className="mt-6 grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor={`${id}-name`} className="font-semibold">
                Name *
              </label>
              <input
                ref={nameInput}
                {...attributes("name")}
                required
                autoComplete="name"
                className={field}
              />
              {error("name")}
            </div>
            <div>
              <label htmlFor={`${id}-email`} className="font-semibold">
                Email *
              </label>
              <input
                {...attributes("email")}
                required
                autoComplete="email"
                type="email"
                className={field}
              />
              {error("email")}
            </div>
            <div className="sm:col-span-2">
              <label htmlFor={`${id}-phone`} className="font-semibold">
                Phone
              </label>
              <input {...attributes("phone")} type="tel" autoComplete="tel" className={field} />
              {error("phone")}
            </div>
            <div className="sm:col-span-2">
              <label htmlFor={`${id}-message`} className="font-semibold">
                Message *
              </label>
              <textarea {...attributes("message")} required rows={5} className={`${field} py-3`} />
              {error("message")}
            </div>
          </div>
          {mode === "live" && <div ref={turnstile.container} className="mt-6" />}
          <button type="submit" aria-disabled={pending} className="btn-copper mt-6">
            {pending ? "Sending..." : "Send message"}
          </button>
          <p role="status" aria-live="polite" className="mt-4 text-sm text-muted-foreground">
            {message}
          </p>
        </form>
      )}
      <div className="space-y-8">
        <div>
          <h2 className="eyebrow">Beyond Physical Fitness</h2>
          <address className="mt-3 space-y-2 text-lg not-italic">
            <p>{section.address}</p>
            <p>
              <a
                href={`tel:${section.phone.replace(/[^0-9+]/g, "")}`}
                className="underline underline-offset-4"
              >
                {section.phone}
              </a>
            </p>
            <p>
              <a
                href={`mailto:${section.email}`}
                className="break-all underline underline-offset-4"
              >
                {section.email}
              </a>
            </p>
          </address>
        </div>
        <div>
          <h2 className="eyebrow">Hours</h2>
          <p className="mt-3 text-lg">{section.hours}</p>
        </div>
      </div>
    </section>
  );
}

function ShopResources() {
  return (
    <nav
      aria-label="More ways to shop"
      data-content-protected
      className="grid w-full gap-4 sm:grid-cols-2"
    >
      <div className="flex min-w-0 flex-col rounded-xl border border-border bg-background p-5">
        <h2 className="text-2xl font-bold uppercase">Looking for nutrition?</h2>
        <p className="mb-5 mt-2 text-sm text-muted-foreground">
          Shakes, supplements and more from our Herbalife nutrition line.
        </p>
        <a
          href={site.nutrition}
          target="_blank"
          rel="noopener noreferrer"
          className="btn-outline mt-auto w-full py-3"
        >
          Shop nutrition <ExternalLink className="size-4 shrink-0" aria-hidden="true" />
          <span className="sr-only"> on Herbalife (opens in new tab)</span>
        </a>
      </div>
      <div className="flex min-w-0 flex-col rounded-xl border border-border bg-background p-5">
        <h2 className="text-2xl font-bold uppercase">Looking for equipment?</h2>
        <p className="mb-5 mt-2 text-sm text-muted-foreground">
          Browse our recommended workout equipment on Amazon.
        </p>
        <a
          href={site.recommendedEquipment}
          target="_blank"
          rel="noopener noreferrer"
          className="btn-outline mt-auto w-full py-3"
        >
          Recommended equipment <ExternalLink className="size-4 shrink-0" aria-hidden="true" />
          <span className="sr-only"> on Amazon (opens in new tab)</span>
        </a>
      </div>
    </nav>
  );
}

function SectionBody({
  section,
  mode,
  headerAside,
}: {
  section: ContentSection;
  mode: ImageMode;
  headerAside?: ReactNode;
}) {
  switch (section.type) {
    case "commerce":
      return null;
    case "header":
      return (
        <PageHero
          eyebrow={section.eyebrow}
          title={section.title}
          {...(section.intro ? { intro: section.intro } : {})}
          aside={headerAside}
        />
      );
    case "text":
      return (
        <section className="mx-auto max-w-4xl px-4 py-16 sm:px-6">
          <h2 className="text-4xl font-bold uppercase">{section.heading}</h2>
          <div data-edit-field="body">
            <RichBody
              plain={section.body}
              {...(section.richBody ? { value: section.richBody } : {})}
            />
          </div>
        </section>
      );
    case "photoText":
      return (
        <section className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-20 sm:px-6 lg:grid-cols-2">
          <ContentImage
            image={section.image}
            mode={mode}
            className="aspect-[4/3] size-full rounded-xl bg-card"
          />
          <div className={section.layout?.imageSide === "right" ? "lg:order-first" : undefined}>
            <h2 className="text-4xl font-bold uppercase md:text-5xl">{section.heading}</h2>
            <div data-edit-field="body">
              <RichBody
                plain={section.body}
                {...(section.richBody ? { value: section.richBody } : {})}
              />
            </div>
            <div className="mt-6 flex flex-wrap gap-3">
              {section.buttonLabel && section.buttonHref && (
                <ManagedLink href={section.buttonHref} className="btn-outline">
                  {section.buttonLabel}
                </ManagedLink>
              )}
              {section.secondaryLabel && section.secondaryHref && (
                <ManagedLink
                  href={section.secondaryHref}
                  className="btn-copper"
                  editField="secondaryButton"
                >
                  {section.secondaryLabel}
                </ManagedLink>
              )}
            </div>
          </div>
        </section>
      );
    case "trainers":
      return (
        <section
          aria-labelledby={`${section.id}-heading`}
          className="mx-auto max-w-7xl px-4 py-12 sm:px-6"
        >
          <h2 id={`${section.id}-heading`} className="text-4xl font-bold uppercase md:text-5xl">
            {section.heading}
          </h2>
          <div className="mt-10 grid items-start gap-8 md:grid-cols-2">
            {section.trainers.map((trainer, index) => (
              <article
                key={index}
                data-edit-item={index}
                className="overflow-hidden rounded-xl border border-border bg-card"
              >
                <ContentImage
                  image={trainer.image}
                  mode={mode}
                  className="aspect-[4/3] w-full bg-background"
                />
                <div className="p-6">
                  <h3 data-edit-field="name" className="text-3xl font-bold uppercase">
                    {trainer.name}
                  </h3>
                  <p data-edit-field="role" className="eyebrow mt-1">
                    {trainer.role}
                  </p>
                  <div data-edit-field="bio">
                    <RichBody
                      plain={trainer.bio}
                      {...(trainer.richBio ? { value: trainer.richBio } : {})}
                    />
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      );
    case "testimonials": {
      const videos = section.stories.filter((story) => story.videoId);
      const written = section.stories.filter((story) => story.quote);
      return (
        <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
          <h2 className="mb-8 text-4xl font-bold uppercase">{section.heading}</h2>
          <Tabs defaultValue={videos.length ? "videos" : "written"}>
            <TabsList
              aria-label="Testimonials"
              className="mb-8 flex h-auto w-full sm:inline-flex sm:w-auto"
            >
              <TabsTrigger value="videos" className="min-h-11 flex-1 px-6 text-base sm:flex-none">
                Videos <span className="ml-2 text-muted-foreground">({videos.length})</span>
              </TabsTrigger>
              <TabsTrigger value="written" className="min-h-11 flex-1 px-6 text-base sm:flex-none">
                Written <span className="ml-2 text-muted-foreground">({written.length})</span>
              </TabsTrigger>
            </TabsList>
            {(
              [
                ["videos", videos],
                ["written", written],
              ] as const
            ).map(([value, stories]) => (
              <TabsContent key={value} value={value}>
                <h2 className="sr-only">
                  {value === "videos" ? "Client videos" : "Written testimonials"}
                </h2>
                <ul className="grid items-start gap-8 md:grid-cols-2 lg:grid-cols-3">
                  {stories.map((story) => (
                    <li key={story.name} data-edit-item={section.stories.indexOf(story)}>
                      <TestimonialCard
                        testimonial={{
                          name: story.name,
                          kind: story.kind,
                          ...(story.quote ? { quote: story.quote } : {}),
                          ...(story.videoId
                            ? value === "videos"
                              ? { id: story.videoId }
                              : { relatedVideoId: story.videoId }
                            : {}),
                        }}
                      />
                    </li>
                  ))}
                </ul>
              </TabsContent>
            ))}
          </Tabs>
        </section>
      );
    }
    case "gallery":
      return (
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
          {section.groups.map((group, index) => (
            <div key={index} data-edit-group={index}>
              <GalleryStrip
                title={group.title}
                images={group.images.map((photo) => ({
                  src: contentImageUrl(photo, mode),
                  alt: photo.alt,
                  fit: photo.fit,
                  focalX: photo.focalX,
                  focalY: photo.focalY,
                }))}
              />
            </div>
          ))}
        </div>
      );
    case "cta":
      return (
        <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
          <h2 className="text-3xl font-bold uppercase">{section.heading}</h2>
          {section.text && <p className="mt-3 text-lg text-muted-foreground">{section.text}</p>}
          <ManagedLink href={section.buttonHref} className="btn-copper mt-6">
            {section.buttonLabel}
          </ManagedLink>
        </section>
      );
    case "scripture":
      return (
        <aside aria-label="Scripture" className="mx-auto max-w-4xl px-4 pt-16 text-center sm:px-6">
          <blockquote className="text-xl leading-relaxed text-muted-foreground">
            <p>{section.text}</p>
            <footer className="mt-4 font-semibold text-copper">{section.reference}</footer>
          </blockquote>
        </aside>
      );
    case "video":
      return <VideoSection section={section} />;
    case "social":
      return (
        <section
          aria-labelledby={`${section.id}-heading`}
          className="mx-auto max-w-3xl px-4 pt-20 sm:px-6"
        >
          <h2 id={`${section.id}-heading`} className="mb-8 text-4xl font-bold uppercase">
            {section.heading}
          </h2>
          <SocialPost url={section.url} text={section.text} />
        </section>
      );
    case "homeHero":
      return (
        <section className="relative overflow-hidden">
          <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-16 sm:px-6 md:py-24 lg:grid-cols-2">
            <div>
              <p className="eyebrow">{section.eyebrow}</p>
              <h1 className="mt-4 text-5xl font-bold uppercase md:text-7xl">
                {section.title} <span className="text-copper-gradient">{section.accent}</span>
              </h1>
              <p className="mt-6 max-w-xl text-lg text-muted-foreground">{section.body}</p>
              <div className="mt-8 flex flex-wrap gap-3">
                <ManagedLink
                  href={section.primaryHref}
                  className="btn-copper"
                  editField="primaryButton"
                >
                  {section.primaryLabel}
                </ManagedLink>
                <ManagedLink
                  href={section.secondaryHref}
                  className="btn-outline"
                  editField="secondaryButton"
                >
                  {section.secondaryLabel}
                </ManagedLink>
              </div>
            </div>
            <ContentImage
              image={section.image}
              mode={mode}
              className="mx-auto aspect-square w-full max-w-lg rounded-full shadow-copper"
            />
          </div>
        </section>
      );
    case "offers": {
      const icons = { certificate: GraduationCap, levels: Dumbbell, online: Laptop, groups: Users };
      return (
        <section
          aria-labelledby={`${section.id}-heading`}
          className="border-y border-border bg-accent"
        >
          <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
            <p className="eyebrow">{section.eyebrow}</p>
            <h2
              id={`${section.id}-heading`}
              className="mt-3 text-4xl font-bold uppercase md:text-5xl"
            >
              {section.heading}
            </h2>
            <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {section.offers.map((offer) => {
                const Icon = icons[offer.icon];
                return (
                  <li key={offer.title} className="rounded-xl border border-border bg-card p-6">
                    <Icon className="size-8 text-copper" aria-hidden="true" />
                    <h3 className="mt-4 text-2xl font-bold uppercase">{offer.title}</h3>
                    <p className="mt-2 text-muted-foreground">{offer.text}</p>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>
      );
    }
    case "documents":
      return (
        <section
          aria-labelledby={`${section.id}-heading`}
          className="mx-auto max-w-7xl px-4 sm:px-6"
        >
          <div className="rounded-2xl border border-border bg-card p-8 md:p-12">
            <h2 id={`${section.id}-heading`} className="text-3xl font-bold uppercase md:text-4xl">
              {section.heading}
            </h2>
            <p className="mt-2 text-muted-foreground">{section.text}</p>
            <ul className="mt-6 flex flex-wrap gap-3">
              {section.documents.map((document) => (
                <li key={document.href}>
                  <ManagedLink href={document.href} className="btn-outline">
                    <Download className="size-4" aria-hidden="true" />
                    {document.label}
                  </ManagedLink>
                </li>
              ))}
            </ul>
          </div>
        </section>
      );
    case "pricing":
      return (
        <>
          <section
            aria-labelledby={`${section.id}-heading`}
            className="mx-auto max-w-7xl px-4 py-20 sm:px-6"
          >
            <p className="eyebrow">{section.eyebrow}</p>
            <h2
              id={`${section.id}-heading`}
              className="mt-3 text-4xl font-bold uppercase md:text-5xl"
            >
              {section.heading}
            </h2>
            <ManagedLink href={section.documentHref} className="btn-outline mt-6">
              {section.documentLabel}
            </ManagedLink>
            <div className="mt-10 grid grid-cols-1 gap-4">
              {section.packages.map((pkg) => {
                const configured = trainingPricing.packages.find((item) => item.id === pkg.id);
                const knownPlans = configured?.title === pkg.title ? configured.plans : undefined;
                return (
                  <details
                    key={pkg.id}
                    className="group min-w-0 overflow-hidden rounded-xl border border-border bg-card"
                  >
                    <summary className="block cursor-pointer p-3 hover:bg-accent focus-visible:-outline-offset-4 sm:p-4 [&::-webkit-details-marker]:hidden">
                      <h3
                        id={`${section.id}-${pkg.id}`}
                        className="flex items-center gap-4 text-2xl font-bold uppercase sm:gap-6 sm:text-3xl"
                      >
                        {configured && (
                          <img
                            src={configured.image}
                            alt=""
                            width={384}
                            height={384}
                            loading="lazy"
                            className="size-20 shrink-0 rounded-lg object-cover sm:size-28"
                          />
                        )}
                        <span className="min-w-0 [overflow-wrap:anywhere]">{pkg.title}</span>
                        <ChevronDown
                          aria-hidden="true"
                          className="ml-auto size-6 shrink-0 text-copper group-open:rotate-180"
                        />
                      </h3>
                    </summary>
                    <p className="border-t border-border p-4 text-muted-foreground sm:p-6">
                      {pkg.description}
                    </p>
                    <div
                      className="overflow-x-auto focus-visible:-outline-offset-4"
                      role="region"
                      aria-label={`${pkg.title} pricing table`}
                      tabIndex={0}
                    >
                      <table className="w-full text-left text-sm">
                        <caption className="px-3 pb-4 text-left font-semibold">
                          {pkg.costLabel}
                        </caption>
                        <thead className="border-y border-border bg-accent">
                          <tr>
                            <th scope="col" className="px-3 py-4">
                              Sessions
                            </th>
                            <th scope="col" className="px-3 py-4">
                              Times per week
                            </th>
                            <th scope="col" className="px-3 py-4 text-right">
                              30 min
                            </th>
                            <th scope="col" className="px-3 py-4 text-right">
                              1 hour
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {pkg.plans.map((plan) => {
                            const knownPlan = knownPlans?.find(
                              (item) =>
                                item.sessions === plan.sessions &&
                                item.frequency === plan.frequency,
                            );
                            return (
                              <tr key={plan.sessions}>
                                <th scope="row" className="px-3 py-4">
                                  {plan.sessions}
                                </th>
                                <td className="px-3 py-4 text-muted-foreground">
                                  {plan.frequency}
                                </td>
                                <td className="px-3 py-4 text-right font-semibold">
                                  <span className="inline-flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
                                    <span>{plan.halfHour}</span>
                                    {knownPlan?.halfHour === plan.halfHour && (
                                      <BuyLink
                                        href={knownPlan.halfHourCheckout}
                                        product={`${pkg.title}, ${plan.sessions} sessions, 30 minutes, ${plan.halfHour}`}
                                      />
                                    )}
                                  </span>
                                </td>
                                <td className="px-3 py-4 text-right font-semibold">
                                  <span className="inline-flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
                                    <span>{plan.hour}</span>
                                    {knownPlan?.hour === plan.hour && (
                                      <BuyLink
                                        href={knownPlan.hourCheckout}
                                        product={`${pkg.title}, ${plan.sessions} sessions, 1 hour, ${plan.hour}`}
                                      />
                                    )}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    {pkg.id === "individual" && (
                      <p className="border-t border-border p-6 text-sm text-muted-foreground">
                        {section.singleSession}{" "}
                        {section.singleSession === trainingPricing.singleSession && (
                          <BuyLink
                            href={trainingPricing.singleSessionCheckout}
                            product="a single individual session, 30 minutes, $49"
                          />
                        )}
                      </p>
                    )}
                  </details>
                );
              })}
            </div>
          </section>
          <section aria-label="Good to know" className="border-y border-border bg-accent">
            <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
              <h2 className="text-3xl font-bold uppercase">Good to know</h2>
              <dl className="mt-8 grid grid-cols-1 gap-8">
                {section.notes.map((note) => {
                  const knownNote = trainingPricing.notes.find(
                    (item) => item.title === note.title && item.text === note.text,
                  );
                  return (
                    <div key={note.title}>
                      <dt className="text-xl font-semibold">{note.title}</dt>
                      <dd className="mt-2 text-muted-foreground">
                        {note.text}{" "}
                        {knownNote?.checkout && (
                          <BuyLink href={knownNote.checkout} product={`${note.title}, $60`} />
                        )}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </div>
          </section>
        </>
      );
    case "contact":
      return <ContactSection section={section} mode={mode} />;
  }
}

export function ContentRenderer({
  content,
  mode = "live",
  selectedSectionId,
  onSelectSection,
  selection,
  onSelectTarget,
  commerce,
}: {
  content: PageContent;
  mode?: ImageMode;
  selectedSectionId?: string;
  onSelectSection?: (id: string) => void;
  selection?: EditorSelection;
  onSelectTarget?: (target: EditorSelection) => void;
  commerce?: ReactNode;
}) {
  const theme = content.theme;
  const fontUrl = googleFontsUrl(theme);
  useEffect(() => {
    if (!fontUrl) return;
    let link = document.querySelector<HTMLLinkElement>("link[data-content-fonts]");
    if (!link) {
      link = document.createElement("link");
      link.rel = "stylesheet";
      link.dataset["contentFonts"] = "true";
      document.head.append(link);
    }
    link.href = fontUrl;
  }, [fontUrl]);
  const themeStyle = theme
    ? ({
        "--background": theme.background,
        "--foreground": theme.foreground,
        "--card": theme.card,
        "--card-foreground": theme.foreground,
        "--muted": theme.card,
        "--muted-foreground": theme.mutedForeground,
        "--accent": theme.card,
        "--accent-foreground": theme.foreground,
        "--copper": theme.accent,
        "--primary": theme.accent,
        "--primary-foreground": theme.accentText,
        "--gradient-copper": `linear-gradient(135deg, ${theme.accent}, ${theme.accent})`,
        "--font-sans": `"${theme.bodyFont}", ui-sans-serif, sans-serif`,
        "--font-display": `"${theme.headingFont}", ui-sans-serif, sans-serif`,
      } as CSSProperties)
    : undefined;
  return (
    <div
      style={themeStyle}
      className={theme ? "bg-background text-foreground" : undefined}
      data-default-theme={!theme ? "true" : undefined}
    >
      {content.sections.map((section) => {
        const body =
          section.type === "commerce" ? (
            (commerce ?? (
              <section className="mx-auto max-w-7xl px-4 py-20">
                <h2 className="text-3xl font-bold uppercase">Store products and checkout</h2>
                <p className="mt-4 text-muted-foreground">
                  Protected: Stripe manages products, stock, cart and checkout. Open the public Shop
                  to test purchasing.
                </p>
              </section>
            ))
          ) : (
            <SectionBody
              section={section}
              mode={mode}
              headerAside={content.slug === "/shop" ? <ShopResources /> : undefined}
            />
          );
        const layoutClass = `${section.layout?.spacing === "compact" ? "content-spacing-compact" : section.layout?.spacing === "generous" ? "content-spacing-generous" : ""} ${section.layout?.width === "full" ? "content-width-full" : ""}`;
        if (!onSelectSection && !onSelectTarget)
          return (
            <div key={section.id} data-content-section={section.id} className={layoutClass}>
              {body}
            </div>
          );
        const selected = (selection?.sectionId ?? selectedSectionId) === section.id;
        return (
          <div
            key={section.id}
            data-content-section={section.id}
            className={`relative ${layoutClass} ${selected ? "outline outline-4 outline-copper -outline-offset-4" : ""}`}
            onClickCapture={(event) => {
              if (!onSelectTarget) return;
              const target = event.target as HTMLElement;
              if (target.closest("[data-content-protected]")) return;
              if (section.type === "pricing" && target.closest("summary")) {
                onSelectTarget({ sectionId: section.id });
                return;
              }
              event.preventDefault();
              event.stopPropagation();
              const itemElement = target.closest<HTMLElement>("[data-edit-item]");
              const groupElement = target.closest<HTMLElement>("[data-edit-group]");
              const fieldElement = target.closest<HTMLElement>("[data-edit-field]");
              let field =
                fieldElement?.dataset["editField"] ??
                (target.closest("h1,h2,h3,h4,h5,h6") ? "heading" : undefined);
              if (section.type === "header" && field === "heading") field = "title";
              if (section.type === "homeHero" && field === "heading") field = "title";
              const item = itemElement ? Number(itemElement.dataset["editItem"]) : undefined;
              const group = groupElement ? Number(groupElement.dataset["editGroup"]) : undefined;
              if (section.type === "gallery" && group !== undefined) {
                const img =
                  target.tagName === "IMG"
                    ? (target as HTMLImageElement)
                    : target.closest("button")?.querySelector("img");
                const photo = section.groups[group]?.images.findIndex(
                  (p) => img?.getAttribute("src") === contentImageUrl(p, mode),
                );
                if (photo !== undefined && photo >= 0) {
                  onSelectTarget({ sectionId: section.id, group, item: photo, field: "image" });
                  return;
                }
              }
              onSelectTarget({
                sectionId: section.id,
                ...(field ? { field } : {}),
                ...(item !== undefined ? { item } : {}),
                ...(group !== undefined ? { group } : {}),
              });
            }}
          >
            {body}
            <Button
              type="button"
              size="sm"
              variant={selected ? "default" : "outline"}
              className="absolute right-3 top-3 z-20 shadow-lg"
              aria-pressed={selected}
              aria-label={`Edit ${sectionLabels[section.type]} section`}
              onClick={() => {
                onSelectSection?.(section.id);
                onSelectTarget?.({ sectionId: section.id });
              }}
            >
              Edit {sectionLabels[section.type]}
            </Button>
          </div>
        );
      })}
    </div>
  );
}
