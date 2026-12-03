import type { ContentSection, ImageUse, RichText } from "./content";
import type { EditorSelection } from "./content-editing";

export const editorModes = {
  click: "A · Click to change",
  form: "B · Form and preview",
  guided: "C · Guided steps",
  advanced: "Advanced · Full editor",
} as const;
export type EditorMode = keyof typeof editorModes;
export const editorModePreference = "bpf-content-editor-layout";
export function isEditorMode(value: string | null): value is EditorMode {
  return value !== null && Object.hasOwn(editorModes, value);
}
export type EditJob = "text" | "photo";
type TargetBase = { selection: EditorSelection; label: string };
export type ContentTarget = TargetBase &
  (
    | { kind: "text" | "longText"; value: string; replace: (value: string) => ContentSection }
    | {
        kind: "richText";
        plain: string;
        value: RichText | undefined;
        replace: (value: RichText) => ContentSection;
      }
    | { kind: "image"; value: ImageUse; replace: (value: ImageUse) => ContentSection }
  );
export const targetKey = (selection: EditorSelection) =>
  JSON.stringify([selection.sectionId, selection.group, selection.item, selection.field]);
export const targetJob = (target: ContentTarget): EditJob =>
  target.kind === "image" ? "photo" : "text";

export type TargetChange =
  | { kind: "text" | "imageSource"; value: string }
  | { kind: "richText"; value: RichText }
  | { kind: "image"; value: ImageUse };

export function applyTargetChange(target: ContentTarget, change: TargetChange): ContentSection {
  if ((target.kind === "text" || target.kind === "longText") && change.kind === "text")
    return target.replace(change.value);
  if (target.kind === "richText" && change.kind === "richText") return target.replace(change.value);
  if (target.kind === "image" && change.kind === "image") return target.replace(change.value);
  if (target.kind === "image" && change.kind === "imageSource")
    return target.replace({ ...target.value, src: change.value });
  throw new Error("This field has changed. Select the content again before editing.");
}

/** The simple layouts offer only fields with an explicit, typed edit operation. */
export function sectionTargets(section: ContentSection): ContentTarget[] {
  const targets: ContentTarget[] = [];
  const select = (field: string, extra: Partial<EditorSelection>) => ({
    sectionId: section.id,
    ...extra,
    field,
  });
  const text = (
    field: string,
    label: string,
    value: string,
    replace: (value: string) => ContentSection,
    long = false,
    extra: Partial<EditorSelection> = {},
  ) =>
    targets.push({
      selection: select(field, extra),
      label,
      kind: long ? "longText" : "text",
      value,
      replace,
    });
  const photo = (
    label: string,
    value: ImageUse,
    replace: (value: ImageUse) => ContentSection,
    extra: Partial<EditorSelection> = {},
  ) => targets.push({ selection: select("image", extra), label, kind: "image", value, replace });
  const rich = (
    field: string,
    label: string,
    plain: string,
    value: RichText | undefined,
    replace: (value: RichText) => ContentSection,
    extra: Partial<EditorSelection> = {},
  ) =>
    targets.push({
      selection: select(field, extra),
      label,
      kind: "richText",
      plain,
      value,
      replace,
    });

  if ("eyebrow" in section)
    text("eyebrow", "Small heading", section.eyebrow, (eyebrow) => ({ ...section, eyebrow }));
  if ("heading" in section)
    text("heading", "Heading", section.heading, (heading) => ({ ...section, heading }));
  switch (section.type) {
    case "commerce":
      break;
    case "header":
      text("title", "Page heading", section.title, (title) => ({ ...section, title }));
      text("intro", "Introduction", section.intro, (intro) => ({ ...section, intro }), true);
      break;
    case "homeHero":
      text("title", "Main heading", section.title, (title) => ({ ...section, title }));
      text("accent", "Accent heading", section.accent, (accent) => ({ ...section, accent }));
      text("body", "Introduction", section.body, (body) => ({ ...section, body }), true);
      photo("Welcome photo", section.image, (image) => ({ ...section, image }));
      text("primaryButton", "First button label", section.primaryLabel, (primaryLabel) => ({
        ...section,
        primaryLabel,
      }));
      text("secondaryButton", "Second button label", section.secondaryLabel, (secondaryLabel) => ({
        ...section,
        secondaryLabel,
      }));
      break;
    case "text":
    case "photoText":
      rich("body", "Text", section.body, section.richBody, (richBody) => ({
        ...section,
        richBody,
      }));
      if (section.type === "photoText") {
        photo("Photo", section.image, (image) => ({ ...section, image }));
        text("button", "Button label", section.buttonLabel, (buttonLabel) => ({
          ...section,
          buttonLabel,
        }));
        text(
          "secondaryButton",
          "Second button label",
          section.secondaryLabel ?? "",
          (secondaryLabel) => ({ ...section, secondaryLabel }),
        );
      }
      break;
    case "trainers":
      section.trainers.forEach((trainer, item) => {
        const patch = (change: Partial<typeof trainer>): ContentSection => ({
          ...section,
          trainers: section.trainers.map((value, i) =>
            i === item ? { ...value, ...change } : value,
          ),
        });
        text("name", `Trainer ${item + 1} name`, trainer.name, (name) => patch({ name }), false, {
          item,
        });
        text("role", `${trainer.name} role`, trainer.role, (role) => patch({ role }), false, {
          item,
        });
        rich(
          "bio",
          `${trainer.name} biography`,
          trainer.bio,
          trainer.richBio,
          (richBio) => patch({ richBio }),
          { item },
        );
        photo(`${trainer.name} photo`, trainer.image, (image) => patch({ image }), { item });
      });
      break;
    case "gallery":
      section.groups.forEach((collection, group) => {
        const patch = (change: Partial<typeof collection>): ContentSection => ({
          ...section,
          groups: section.groups.map((value, i) => (i === group ? { ...value, ...change } : value)),
        });
        text(
          "title",
          `Collection ${group + 1} name`,
          collection.title,
          (title) => patch({ title }),
          false,
          { group },
        );
        collection.images.forEach((image, item) =>
          photo(
            `${collection.title}: photo ${item + 1}`,
            image,
            (next) =>
              patch({ images: collection.images.map((value, i) => (i === item ? next : value)) }),
            { group, item },
          ),
        );
      });
      break;
    case "testimonials":
      section.stories.forEach((story, item) => {
        const patch = (change: Partial<typeof story>): ContentSection => ({
          ...section,
          stories: section.stories.map((value, i) =>
            i === item ? { ...value, ...change } : value,
          ),
        });
        text("name", `Client ${item + 1} name`, story.name, (name) => patch({ name }), false, {
          item,
        });
        text("kind", `${story.name} training type`, story.kind, (kind) => patch({ kind }), false, {
          item,
        });
        text("quote", `${story.name} quote`, story.quote, (quote) => patch({ quote }), true, {
          item,
        });
      });
      break;
    case "cta":
      text("text", "Text", section.text, (value) => ({ ...section, text: value }), true);
      text("button", "Button label", section.buttonLabel, (buttonLabel) => ({
        ...section,
        buttonLabel,
      }));
      break;
    case "scripture":
      text("text", "Scripture", section.text, (value) => ({ ...section, text: value }), true);
      text("reference", "Reference", section.reference, (reference) => ({ ...section, reference }));
      break;
    case "social":
    case "documents":
      text(
        "text",
        section.type === "social" ? "Post text" : "Instructions",
        section.text,
        (value) => ({ ...section, text: value }),
        true,
      );
      break;
    case "offers":
      section.offers.forEach((offer, item) => {
        const patch = (change: Partial<typeof offer>): ContentSection => ({
          ...section,
          offers: section.offers.map((value, i) => (i === item ? { ...value, ...change } : value)),
        });
        text(
          "title",
          `Offer ${item + 1} heading`,
          offer.title,
          (title) => patch({ title }),
          false,
          { item },
        );
        text(
          "text",
          `Offer ${item + 1} text`,
          offer.text,
          (value) => patch({ text: value }),
          true,
          { item },
        );
      });
      break;
    case "pricing":
      text(
        "singleSession",
        "Single-session note",
        section.singleSession,
        (singleSession) => ({ ...section, singleSession }),
        true,
      );
      break;
    case "contact":
      text("formHeading", "Form heading", section.formHeading, (formHeading) => ({
        ...section,
        formHeading,
      }));
      text(
        "address",
        "Mailing address",
        section.address,
        (address) => ({ ...section, address }),
        true,
      );
      text("phone", "Phone", section.phone, (phone) => ({ ...section, phone }));
      text("email", "Email", section.email, (email) => ({ ...section, email }));
      text("hours", "Hours", section.hours, (hours) => ({ ...section, hours }));
      break;
    case "video":
      break;
  }
  return targets;
}
