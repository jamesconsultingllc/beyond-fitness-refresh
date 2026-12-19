import { useId, useState, type ChangeEvent, type ReactNode } from "react";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { ContentSection, ImageUse, PageContent, PageTheme } from "@bpf/content/content";
import { defaultPageTheme, isSecureImageUrl, themeContrastErrors } from "@bpf/content/content";
import { contentImageUrl } from "@bpf/ui/content/ContentRenderer";
import { Field, fieldClass } from "./form";
import { uploadContentImage } from "../../lib/content-api";
import { MediaPicker } from "./media-picker";
import { Button } from "@bpf/ui/ui/button";
import { RichTextField } from "./rich-text-field";

export function TextField({
  label,
  value,
  onChange,
  hint,
  required = false,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  required?: boolean;
  type?: string;
}) {
  const id = useId();
  return (
    <Field label={label} htmlFor={id} hint={hint}>
      <input
        id={id}
        type={type}
        value={value}
        required={required}
        onChange={(event) => onChange(event.target.value)}
        className={fieldClass}
      />
    </Field>
  );
}

export function TextAreaField({
  label,
  value,
  onChange,
  hint,
  rows = 5,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  rows?: number;
}) {
  const id = useId();
  return (
    <Field label={label} htmlFor={id} hint={hint}>
      <textarea
        id={id}
        value={value}
        rows={rows}
        onChange={(event) => onChange(event.target.value)}
        className={`${fieldClass} h-auto min-h-28 py-3`}
      />
    </Field>
  );
}

export function ImageField({
  label,
  image,
  onChange,
}: {
  label: string;
  image: ImageUse;
  onChange: (image: ImageUse) => void;
}) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [photoLink, setPhotoLink] = useState(image.src.startsWith("r2:") ? "" : image.src);
  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error("That photo is too large (5 MB max).");
      return;
    }
    setBusy(true);
    try {
      const src = await uploadContentImage(file);
      onChange({ ...image, src });
      toast.success("Photo added to this draft. It is not public until you publish.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Photo upload failed.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <fieldset className="space-y-4 rounded-lg border border-border p-4">
      <legend className="px-2 text-base font-semibold">{label}</legend>
      <div className="grid min-w-0 gap-4">
        <div
          role="slider"
          aria-label="Photo focal point"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={image.focalX}
          aria-valuetext={`Horizontal ${image.focalX} percent, vertical ${image.focalY} percent`}
          tabIndex={0}
          onKeyDown={(event) => {
            const deltas: Record<string, [number, number]> = {
              ArrowLeft: [-1, 0],
              ArrowRight: [1, 0],
              ArrowUp: [0, -1],
              ArrowDown: [0, 1],
            };
            const delta = deltas[event.key];
            if (delta) {
              event.preventDefault();
              onChange({
                ...image,
                focalX: Math.min(100, Math.max(0, image.focalX + delta[0])),
                focalY: Math.min(100, Math.max(0, image.focalY + delta[1])),
              });
            }
          }}
          onClick={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            onChange({
              ...image,
              focalX: Math.round(((event.clientX - box.left) / box.width) * 100),
              focalY: Math.round(((event.clientY - box.top) / box.height) * 100),
            });
          }}
          className="relative flex aspect-[4/3] cursor-crosshair items-center justify-center overflow-hidden rounded-md border border-border bg-background"
        >
          <img
            src={contentImageUrl(image, "draft")}
            alt={image.alt}
            className={`size-full ${image.fit === "cover" ? "object-cover" : "object-contain"}`}
            style={{ objectPosition: `${image.focalX}% ${image.focalY}%` }}
          />
          {image.fit === "cover" && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-primary bg-background/50"
              style={{ left: `${image.focalX}%`, top: `${image.focalY}%` }}
            />
          )}
        </div>
        <div className="space-y-3">
          <label
            htmlFor={`${id}-upload`}
            className="btn-outline inline-flex cursor-pointer text-sm"
          >
            {busy ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <ImagePlus className="size-4" aria-hidden="true" />
            )}
            {busy ? "Uploading" : "Upload photo"}
          </label>
          <input
            id={`${id}-upload`}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            disabled={busy}
            onChange={(event) => void upload(event)}
          />
          <Button
            type="button"
            variant="outline"
            className="h-auto min-h-11 whitespace-normal"
            onClick={() => setPickerOpen(true)}
          >
            Choose existing photo
          </Button>
          <p className="text-sm text-muted-foreground">
            JPG, PNG or WebP, 5 MB maximum. The original upload is preserved privately.
          </p>
          <div>
            <label htmlFor={`${id}-link`} className="text-sm font-semibold">
              Photo web address
            </label>
            <div className="mt-2 flex flex-wrap gap-2">
              <input
                id={`${id}-link`}
                value={photoLink}
                onChange={(event) => setPhotoLink(event.target.value)}
                placeholder="https://…"
                className={`${fieldClass} min-w-48 flex-1`}
              />
              <button
                type="button"
                className="btn-outline !min-h-11 !px-3 text-sm"
                disabled={!isSecureImageUrl(photoLink.trim())}
                onClick={() => onChange({ ...image, src: photoLink.trim() })}
              >
                Use link
              </button>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              Use a secure https address, or upload a new photo above.
            </p>
          </div>
        </div>
      </div>
      <MediaPicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onChoose={(src) => onChange({ ...image, src })}
      />
      <TextField
        label="Photo description (alt text)"
        value={image.alt}
        onChange={(alt) => onChange({ ...image, alt })}
        hint="Describe what someone cannot see. Leave empty only for a decorative photo."
      />
      <div role="radiogroup" aria-label={`${label} sizing`} className="grid gap-3">
        {(["contain", "cover"] as const).map((fit) => (
          <label
            key={fit}
            className="flex min-h-16 cursor-pointer items-start gap-3 rounded-md border border-border p-3 has-checked:border-copper has-checked:bg-accent"
          >
            <input
              type="radio"
              name={`${id}-fit`}
              value={fit}
              checked={image.fit === fit}
              onChange={() => onChange({ ...image, fit })}
              className="mt-1 size-4"
            />
            <span>
              <span className="block font-semibold">
                {fit === "contain" ? "Show whole photo" : "Fill frame"}
              </span>
              <span className="text-sm text-muted-foreground">
                {fit === "contain"
                  ? "Nothing is stretched or cut off."
                  : "Crop without stretching; position the important part below."}
              </span>
            </span>
          </label>
        ))}
      </div>
      {image.fit === "cover" && (
        <div className="grid gap-4 sm:grid-cols-2">
          {(["focalX", "focalY"] as const).map((axis) => (
            <div key={axis}>
              <label htmlFor={`${id}-${axis}`} className="text-sm font-semibold">
                {axis === "focalX"
                  ? "Important part: left to right"
                  : "Important part: top to bottom"}
              </label>
              <input
                id={`${id}-${axis}`}
                type="range"
                min="0"
                max="100"
                step="1"
                value={image[axis]}
                onChange={(event) => onChange({ ...image, [axis]: Number(event.target.value) })}
                className="mt-3 h-11 w-full accent-copper"
              />
              <output htmlFor={`${id}-${axis}`} className="text-sm text-muted-foreground">
                {image[axis]}%
              </output>
            </div>
          ))}
          <p className="text-sm text-muted-foreground sm:col-span-2">
            Use the sliders or arrow keys. Switch the main preview between phone and desktop to
            check the crop.
          </p>
        </div>
      )}
    </fieldset>
  );
}

function AddRemove({
  label,
  onAdd,
  onRemove,
}: {
  label: string;
  onAdd: () => void;
  onRemove?: (() => void) | undefined;
}) {
  return (
    <div className="flex flex-wrap gap-3">
      <button type="button" className="btn-outline !min-h-10 !px-3 text-sm" onClick={onAdd}>
        Add {label}
      </button>
      {onRemove && (
        <button
          type="button"
          className="inline-flex min-h-10 items-center gap-2 px-2 text-sm text-muted-foreground"
          onClick={onRemove}
        >
          <Trash2 className="size-4" aria-hidden="true" /> Remove {label}
        </button>
      )}
    </div>
  );
}

export function SectionFields({
  section,
  onChange,
}: {
  section: ContentSection;
  onChange: (section: ContentSection) => void;
}) {
  switch (section.type) {
    case "commerce":
      return <p>Protected: store products and checkout are managed by Stripe.</p>;
    case "header":
      return (
        <div className="space-y-5">
          <TextField
            label="Small heading"
            value={section.eyebrow}
            onChange={(eyebrow) => onChange({ ...section, eyebrow })}
          />
          <TextField
            label="Page heading"
            value={section.title}
            onChange={(title) => onChange({ ...section, title })}
            required
          />
          <TextAreaField
            label="Introduction"
            value={section.intro}
            onChange={(intro) => onChange({ ...section, intro })}
          />
        </div>
      );
    case "text":
      return (
        <div className="space-y-5">
          <TextField
            label="Heading"
            value={section.heading}
            onChange={(heading) => onChange({ ...section, heading })}
            required
          />
          <RichTextField
            label="Text"
            plain={section.body}
            {...(section.richBody ? { value: section.richBody } : {})}
            onChange={(richBody) => onChange({ ...section, richBody })}
          />
        </div>
      );
    case "photoText":
      return (
        <div className="space-y-5">
          <TextField
            label="Heading"
            value={section.heading}
            onChange={(heading) => onChange({ ...section, heading })}
            required
          />
          <RichTextField
            label="Text"
            plain={section.body}
            {...(section.richBody ? { value: section.richBody } : {})}
            onChange={(richBody) => onChange({ ...section, richBody })}
          />
          <ImageField
            label="Photo"
            image={section.image}
            onChange={(image) => onChange({ ...section, image })}
          />
          <TextField
            label="Button label (optional)"
            value={section.buttonLabel}
            onChange={(buttonLabel) => onChange({ ...section, buttonLabel })}
          />
          <TextField
            label="Button destination"
            value={section.buttonHref}
            onChange={(buttonHref) => onChange({ ...section, buttonHref })}
            hint="Use /contact for a site page or a full https address."
          />
          <TextField
            label="Second button label (optional)"
            value={section.secondaryLabel ?? ""}
            onChange={(secondaryLabel) => onChange({ ...section, secondaryLabel })}
          />
          <TextField
            label="Second button destination"
            value={section.secondaryHref ?? ""}
            onChange={(secondaryHref) => onChange({ ...section, secondaryHref })}
          />
        </div>
      );
    case "trainers":
      return (
        <div className="space-y-5">
          <TextField
            label="Section heading"
            value={section.heading}
            onChange={(heading) => onChange({ ...section, heading })}
            required
          />
          {section.trainers.map((trainer, index) => (
            <details
              key={index}
              className="rounded-lg border border-border p-4"
              open={section.trainers.length === 1}
            >
              <summary className="min-h-11 cursor-pointer font-semibold">
                {trainer.name || `Trainer ${index + 1}`}
              </summary>
              <div className="space-y-5 pt-4">
                <TextField
                  label="Trainer name"
                  value={trainer.name}
                  onChange={(name) =>
                    onChange({
                      ...section,
                      trainers: section.trainers.map((item, i) =>
                        i === index ? { ...item, name } : item,
                      ),
                    })
                  }
                  required
                />
                <TextField
                  label="Trainer role"
                  value={trainer.role}
                  onChange={(role) =>
                    onChange({
                      ...section,
                      trainers: section.trainers.map((item, i) =>
                        i === index ? { ...item, role } : item,
                      ),
                    })
                  }
                />
                <TextAreaField
                  label="Trainer bio"
                  value={trainer.bio}
                  onChange={(bio) =>
                    onChange({
                      ...section,
                      trainers: section.trainers.map((item, i) =>
                        i === index ? { ...item, bio } : item,
                      ),
                    })
                  }
                  rows={9}
                />
                <ImageField
                  label="Trainer photo"
                  image={trainer.image}
                  onChange={(image) =>
                    onChange({
                      ...section,
                      trainers: section.trainers.map((item, i) =>
                        i === index ? { ...item, image } : item,
                      ),
                    })
                  }
                />
              </div>
            </details>
          ))}
          <AddRemove
            label="trainer"
            onAdd={() =>
              onChange({
                ...section,
                trainers: [
                  ...section.trainers,
                  { name: "New trainer", role: "", bio: "", image: { ...defaultImage } },
                ],
              })
            }
            onRemove={
              section.trainers.length
                ? () => onChange({ ...section, trainers: section.trainers.slice(0, -1) })
                : undefined
            }
          />
        </div>
      );
    case "testimonials":
      return (
        <div className="space-y-5">
          <TextField
            label="Section heading"
            value={section.heading}
            onChange={(heading) => onChange({ ...section, heading })}
            required
          />
          {section.stories.map((story, index) => (
            <details key={`${story.name}-${index}`} className="rounded-lg border border-border p-4">
              <summary className="min-h-11 cursor-pointer font-semibold">{story.name}</summary>
              <div className="space-y-5 pt-4">
                <TextField
                  label="Client name"
                  value={story.name}
                  onChange={(name) =>
                    onChange({
                      ...section,
                      stories: section.stories.map((item, i) =>
                        i === index ? { ...item, name } : item,
                      ),
                    })
                  }
                  required
                />
                <TextField
                  label="Training type"
                  value={story.kind}
                  onChange={(kind) =>
                    onChange({
                      ...section,
                      stories: section.stories.map((item, i) =>
                        i === index ? { ...item, kind } : item,
                      ),
                    })
                  }
                />
                <TextField
                  label="YouTube video ID (optional)"
                  value={story.videoId}
                  onChange={(videoId) =>
                    onChange({
                      ...section,
                      stories: section.stories.map((item, i) =>
                        i === index ? { ...item, videoId } : item,
                      ),
                    })
                  }
                  hint="The letters and numbers after watch?v= in the video address."
                />
                <TextAreaField
                  label="Full quote"
                  value={story.quote}
                  onChange={(quote) =>
                    onChange({
                      ...section,
                      stories: section.stories.map((item, i) =>
                        i === index ? { ...item, quote } : item,
                      ),
                    })
                  }
                  rows={9}
                />
                <button
                  type="button"
                  className="inline-flex min-h-11 items-center gap-2 text-sm text-muted-foreground"
                  onClick={() =>
                    onChange({ ...section, stories: section.stories.filter((_, i) => i !== index) })
                  }
                >
                  <Trash2 className="size-4" aria-hidden="true" /> Remove testimonial
                </button>
              </div>
            </details>
          ))}
          <AddRemove
            label="testimonial"
            onAdd={() =>
              onChange({
                ...section,
                stories: [
                  ...section.stories,
                  { name: "New client", kind: "Personal Training", quote: "", videoId: "" },
                ],
              })
            }
          />
        </div>
      );
    case "gallery":
      return (
        <div className="space-y-5">
          {section.groups.map((group, groupIndex) => (
            <details key={groupIndex} className="rounded-lg border border-border p-4">
              <summary className="min-h-11 cursor-pointer font-semibold">
                {group.title} ({group.images.length} photos)
              </summary>
              <div className="space-y-5 pt-4">
                <TextField
                  label="Gallery section name"
                  value={group.title}
                  onChange={(title) =>
                    onChange({
                      ...section,
                      groups: section.groups.map((item, i) =>
                        i === groupIndex ? { ...item, title } : item,
                      ),
                    })
                  }
                  required
                />
                {group.images.map((photo, photoIndex) => (
                  <details key={photoIndex} className="rounded-md border border-border p-3">
                    <summary className="min-h-11 cursor-pointer text-sm">
                      Photo {photoIndex + 1}: {photo.alt}
                    </summary>
                    <div className="pt-3">
                      <ImageField
                        label={`Photo ${photoIndex + 1}`}
                        image={photo}
                        onChange={(image) =>
                          onChange({
                            ...section,
                            groups: section.groups.map((item, i) =>
                              i === groupIndex
                                ? {
                                    ...item,
                                    images: item.images.map((entry, j) =>
                                      j === photoIndex ? image : entry,
                                    ),
                                  }
                                : item,
                            ),
                          })
                        }
                      />
                      <button
                        type="button"
                        className="mt-3 inline-flex min-h-11 items-center gap-2 text-sm text-muted-foreground"
                        onClick={() =>
                          onChange({
                            ...section,
                            groups: section.groups.map((item, i) =>
                              i === groupIndex
                                ? {
                                    ...item,
                                    images: item.images.filter((_, j) => j !== photoIndex),
                                  }
                                : item,
                            ),
                          })
                        }
                      >
                        <Trash2 className="size-4" aria-hidden="true" /> Remove photo
                      </button>
                    </div>
                  </details>
                ))}
                <AddRemove
                  label="photo"
                  onAdd={() =>
                    onChange({
                      ...section,
                      groups: section.groups.map((item, i) =>
                        i === groupIndex
                          ? { ...item, images: [...item.images, { ...defaultImage }] }
                          : item,
                      ),
                    })
                  }
                />
              </div>
            </details>
          ))}
          <AddRemove
            label="gallery section"
            onAdd={() =>
              onChange({
                ...section,
                groups: [...section.groups, { title: "New gallery", images: [] }],
              })
            }
            onRemove={
              section.groups.length
                ? () => onChange({ ...section, groups: section.groups.slice(0, -1) })
                : undefined
            }
          />
        </div>
      );
    case "cta":
      return (
        <div className="space-y-5">
          <TextField
            label="Heading"
            value={section.heading}
            onChange={(heading) => onChange({ ...section, heading })}
            required
          />
          <TextAreaField
            label="Text"
            value={section.text}
            onChange={(text) => onChange({ ...section, text })}
          />
          <TextField
            label="Button label"
            value={section.buttonLabel}
            onChange={(buttonLabel) => onChange({ ...section, buttonLabel })}
            required
          />
          <TextField
            label="Button destination"
            value={section.buttonHref}
            onChange={(buttonHref) => onChange({ ...section, buttonHref })}
            required
          />
        </div>
      );
    case "scripture":
      return (
        <div className="space-y-5">
          <TextAreaField
            label="Scripture"
            value={section.text}
            onChange={(text) => onChange({ ...section, text })}
          />
          <TextField
            label="Reference"
            value={section.reference}
            onChange={(reference) => onChange({ ...section, reference })}
            required
          />
        </div>
      );
    case "video":
      return (
        <div className="space-y-5">
          <TextField
            label="Heading"
            value={section.heading}
            onChange={(heading) => onChange({ ...section, heading })}
            required
          />
          <TextField
            label="YouTube video ID"
            value={section.youtubeId}
            onChange={(youtubeId) => onChange({ ...section, youtubeId })}
            required
          />
        </div>
      );
    case "social":
      return (
        <div className="space-y-5">
          <TextField
            label="Heading"
            value={section.heading}
            onChange={(heading) => onChange({ ...section, heading })}
            required
          />
          <TextAreaField
            label="Post text"
            value={section.text}
            onChange={(text) => onChange({ ...section, text })}
          />
          <TextField
            label="Post web address"
            value={section.url}
            onChange={(url) => onChange({ ...section, url })}
            required
          />
        </div>
      );
    case "homeHero":
      return (
        <div className="space-y-5">
          <TextField
            label="Small heading"
            value={section.eyebrow}
            onChange={(eyebrow) => onChange({ ...section, eyebrow })}
          />
          <TextField
            label="Main heading"
            value={section.title}
            onChange={(title) => onChange({ ...section, title })}
            required
          />
          <TextField
            label="Copper heading"
            value={section.accent}
            onChange={(accent) => onChange({ ...section, accent })}
          />
          <TextAreaField
            label="Introduction"
            value={section.body}
            onChange={(body) => onChange({ ...section, body })}
          />
          <ImageField
            label="Welcome photo"
            image={section.image}
            onChange={(image) => onChange({ ...section, image })}
          />
          <TextField
            label="First button label"
            value={section.primaryLabel}
            onChange={(primaryLabel) => onChange({ ...section, primaryLabel })}
            required
          />
          <TextField
            label="First button destination"
            value={section.primaryHref}
            onChange={(primaryHref) => onChange({ ...section, primaryHref })}
            required
          />
          <TextField
            label="Second button label"
            value={section.secondaryLabel}
            onChange={(secondaryLabel) => onChange({ ...section, secondaryLabel })}
            required
          />
          <TextField
            label="Second button destination"
            value={section.secondaryHref}
            onChange={(secondaryHref) => onChange({ ...section, secondaryHref })}
            required
          />
        </div>
      );
    case "offers":
      return (
        <div className="space-y-5">
          <TextField
            label="Small heading"
            value={section.eyebrow}
            onChange={(eyebrow) => onChange({ ...section, eyebrow })}
          />
          <TextField
            label="Section heading"
            value={section.heading}
            onChange={(heading) => onChange({ ...section, heading })}
            required
          />
          {section.offers.map((offer, index) => (
            <div key={index} className="space-y-4 rounded-lg border border-border p-4">
              <TextField
                label={`Offer ${index + 1} heading`}
                value={offer.title}
                onChange={(title) =>
                  onChange({
                    ...section,
                    offers: section.offers.map((item, i) =>
                      i === index ? { ...item, title } : item,
                    ),
                  })
                }
              />
              <TextAreaField
                label="Offer text"
                value={offer.text}
                onChange={(text) =>
                  onChange({
                    ...section,
                    offers: section.offers.map((item, i) =>
                      i === index ? { ...item, text } : item,
                    ),
                  })
                }
              />
            </div>
          ))}
        </div>
      );
    case "documents":
      return (
        <div className="space-y-5">
          <TextField
            label="Heading"
            value={section.heading}
            onChange={(heading) => onChange({ ...section, heading })}
            required
          />
          <TextAreaField
            label="Instructions"
            value={section.text}
            onChange={(text) => onChange({ ...section, text })}
          />
          {section.documents.map((document, index) => (
            <div key={index} className="space-y-4 rounded-lg border border-border p-4">
              <TextField
                label={`Document ${index + 1} label`}
                value={document.label}
                onChange={(label) =>
                  onChange({
                    ...section,
                    documents: section.documents.map((item, i) =>
                      i === index ? { ...item, label } : item,
                    ),
                  })
                }
              />
              <TextField
                label="Document web address"
                value={document.href}
                onChange={(href) =>
                  onChange({
                    ...section,
                    documents: section.documents.map((item, i) =>
                      i === index ? { ...item, href } : item,
                    ),
                  })
                }
              />
            </div>
          ))}
        </div>
      );
    case "pricing":
      return (
        <div className="space-y-5">
          <TextField
            label="Small heading"
            value={section.eyebrow}
            onChange={(eyebrow) => onChange({ ...section, eyebrow })}
          />
          <TextField
            label="Heading"
            value={section.heading}
            onChange={(heading) => onChange({ ...section, heading })}
            required
          />
          <TextField
            label="Price document label"
            value={section.documentLabel}
            onChange={(documentLabel) => onChange({ ...section, documentLabel })}
          />
          <TextField
            label="Price document address"
            value={section.documentHref}
            onChange={(documentHref) => onChange({ ...section, documentHref })}
          />
          <TextAreaField
            label="Single-session note"
            value={section.singleSession}
            onChange={(singleSession) => onChange({ ...section, singleSession })}
          />
          {section.packages.map((pkg, index) => (
            <details key={pkg.id} className="rounded-lg border border-border p-4">
              <summary className="min-h-11 cursor-pointer font-semibold">{pkg.title}</summary>
              <div className="space-y-4 pt-4">
                <TextField
                  label="Package name"
                  value={pkg.title}
                  onChange={(title) =>
                    onChange({
                      ...section,
                      packages: section.packages.map((item, i) =>
                        i === index ? { ...item, title } : item,
                      ),
                    })
                  }
                />
                <TextField
                  label="Package description"
                  value={pkg.description}
                  onChange={(description) =>
                    onChange({
                      ...section,
                      packages: section.packages.map((item, i) =>
                        i === index ? { ...item, description } : item,
                      ),
                    })
                  }
                />
                {pkg.plans.map((plan, planIndex) => (
                  <fieldset
                    key={plan.sessions}
                    className="grid gap-3 rounded-md border border-border p-3 sm:grid-cols-2"
                  >
                    <legend>
                      {plan.sessions} sessions · {plan.frequency}
                    </legend>
                    <TextField
                      label="30-minute price"
                      value={plan.halfHour}
                      onChange={(halfHour) =>
                        onChange({
                          ...section,
                          packages: section.packages.map((item, i) =>
                            i === index
                              ? {
                                  ...item,
                                  plans: item.plans.map((entry, j) =>
                                    j === planIndex ? { ...entry, halfHour } : entry,
                                  ),
                                }
                              : item,
                          ),
                        })
                      }
                    />
                    <TextField
                      label="One-hour price"
                      value={plan.hour}
                      onChange={(hour) =>
                        onChange({
                          ...section,
                          packages: section.packages.map((item, i) =>
                            i === index
                              ? {
                                  ...item,
                                  plans: item.plans.map((entry, j) =>
                                    j === planIndex ? { ...entry, hour } : entry,
                                  ),
                                }
                              : item,
                          ),
                        })
                      }
                    />
                  </fieldset>
                ))}
              </div>
            </details>
          ))}
          {section.notes.map((note, index) => (
            <div key={index} className="space-y-4 rounded-lg border border-border p-4">
              <TextField
                label="Note heading"
                value={note.title}
                onChange={(title) =>
                  onChange({
                    ...section,
                    notes: section.notes.map((item, i) =>
                      i === index ? { ...item, title } : item,
                    ),
                  })
                }
              />
              <TextAreaField
                label="Note text"
                value={note.text}
                onChange={(text) =>
                  onChange({
                    ...section,
                    notes: section.notes.map((item, i) => (i === index ? { ...item, text } : item)),
                  })
                }
              />
            </div>
          ))}
        </div>
      );
    case "contact":
      return (
        <div className="space-y-5">
          <TextField
            label="Form heading"
            value={section.formHeading}
            onChange={(formHeading) => onChange({ ...section, formHeading })}
            required
          />
          <TextAreaField
            label="Mailing address"
            value={section.address}
            onChange={(address) => onChange({ ...section, address })}
          />
          <TextField
            label="Phone"
            value={section.phone}
            onChange={(phone) => onChange({ ...section, phone })}
            type="tel"
          />
          <TextField
            label="Email"
            value={section.email}
            onChange={(email) => onChange({ ...section, email })}
            type="email"
            required
          />
          <TextField
            label="Hours"
            value={section.hours}
            onChange={(hours) => onChange({ ...section, hours })}
          />
        </div>
      );
  }
}

const defaultImage: ImageUse = {
  src: "https://img1.wsimg.com/isteam/ip/29020586-335f-44e1-834a-ec220d0bf812/Fitness%20Studio%20(2).jpg/:/rs=w:1400",
  alt: "Beyond Physical Fitness training studio",
  fit: "cover",
  focalX: 50,
  focalY: 50,
};

export function PageSettings({
  content,
  onChange,
  existing,
}: {
  content: PageContent;
  onChange: (content: PageContent) => void;
  existing: boolean;
}) {
  const theme = content.theme ?? defaultPageTheme;
  const errors = themeContrastErrors(theme);
  const setTheme = (values: Partial<PageTheme>) =>
    onChange({ ...content, theme: { ...theme, ...values } });
  return (
    <div className="space-y-6">
      <TextField
        label="Page name"
        value={content.title}
        onChange={(title) => onChange({ ...content, title })}
        required
      />
      <div>
        <label htmlFor="page-public-address" className="text-sm font-semibold">
          Public address
        </label>
        <input
          id="page-public-address"
          value={content.slug}
          readOnly
          aria-readonly="true"
          className={`${fieldClass} mt-2 text-muted-foreground`}
        />
        <p className="mt-1 text-sm text-muted-foreground">
          This address stays fixed to preserve links{existing ? " and the existing page URL" : ""}.
        </p>
      </div>
      <TextAreaField
        label="Search description"
        value={content.description}
        onChange={(description) => onChange({ ...content, description })}
        rows={3}
      />
      <label className="flex min-h-12 items-center gap-3 rounded-md border border-border p-3">
        <input
          type="checkbox"
          checked={content.navigation}
          onChange={(event) => onChange({ ...content, navigation: event.target.checked })}
          className="size-5 accent-copper"
        />
        <span>
          <span className="block font-semibold">Add to navigation</span>
          <span className="text-sm text-muted-foreground">
            This takes effect only when you publish.
          </span>
        </span>
      </label>
      <fieldset className="space-y-4 rounded-lg border border-border p-4">
        <legend className="px-2 font-semibold">Colors and fonts</legend>
        <p className="text-sm text-muted-foreground">
          The current site palette and fonts are the starting point. Changes stay in this page's
          draft and history.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          {(
            [
              ["background", "Page background"],
              ["foreground", "Main text"],
              ["card", "Card background"],
              ["mutedForeground", "Secondary text"],
              ["accent", "Buttons and accents"],
              ["accentText", "Button text"],
            ] as const
          ).map(([key, label]) => (
            <div key={key}>
              <label htmlFor={`theme-${key}`} className="text-sm font-semibold">
                {label}
              </label>
              <div className="mt-2 flex gap-2">
                <input
                  id={`theme-${key}`}
                  type="color"
                  value={theme[key]}
                  onChange={(event) => setTheme({ [key]: event.target.value })}
                  className="h-11 w-14 cursor-pointer rounded border border-border bg-background"
                />
                <input
                  aria-label={`${label} hex value`}
                  value={theme[key]}
                  onChange={(event) => setTheme({ [key]: event.target.value })}
                  className={fieldClass}
                  pattern="#[0-9A-Fa-f]{6}"
                />
              </div>
            </div>
          ))}
        </div>
        <TextField
          label="Body font"
          value={theme.bodyFont}
          onChange={(bodyFont) => setTheme({ bodyFont })}
          hint="Any Google Font or installed font family, such as Manrope, Merriweather, or Arial."
        />
        <TextField
          label="Heading font"
          value={theme.headingFont}
          onChange={(headingFont) => setTheme({ headingFont })}
          hint="Any Google Font or installed font family, such as Barlow Condensed, Oswald, or Georgia."
        />
        <button
          type="button"
          className="btn-outline !min-h-10 !px-3 text-sm"
          onClick={() => {
            const { theme: _theme, ...withoutTheme } = content;
            onChange(withoutTheme);
          }}
        >
          Use site default colors and fonts
        </button>
        <div role="status" aria-live="polite">
          {errors.length ? (
            <ul className="space-y-2 text-sm text-destructive">
              {errors.map((error) => (
                <li key={error}>{error}</li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              Text and button color pairs meet the 4.5:1 contrast target.
            </p>
          )}
        </div>
      </fieldset>
    </div>
  );
}
