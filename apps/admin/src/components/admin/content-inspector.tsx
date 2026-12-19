import { ArrowDown, ArrowUp, Copy, Plus, Trash2 } from "lucide-react";
import { Button } from "@bpf/ui/ui/button";
import { type ContentSection, type ImageUse } from "@bpf/content/content";
import { reorder, type EditorSelection } from "@bpf/content/content-editing";
import { ImageField, SectionFields, TextAreaField, TextField } from "./content-fields";
import { RichTextField } from "./rich-text-field";
const placeholder: ImageUse = {
  src: "https://img1.wsimg.com/isteam/ip/29020586-335f-44e1-834a-ec220d0bf812/Fitness%20Studio%20(2).jpg/:/rs=w:1400",
  alt: "",
  fit: "cover",
  focalX: 50,
  focalY: 50,
};
export function ItemActions({
  name,
  index,
  count,
  onMove,
  onDuplicate,
  onRemove,
}: {
  name: string;
  index: number;
  count: number;
  onMove: (direction: -1 | 1) => void;
  onDuplicate: () => void;
  onRemove: () => void;
}) {
  return (
    <div className="flex flex-wrap gap-1" role="group" aria-label={`${name} actions`}>
      {[
        {
          label: `Move ${name} up`,
          icon: ArrowUp,
          disabled: index === 0,
          action: () => onMove(-1),
        },
        {
          label: `Move ${name} down`,
          icon: ArrowDown,
          disabled: index === count - 1,
          action: () => onMove(1),
        },
        { label: `Duplicate ${name}`, icon: Copy, disabled: false, action: onDuplicate },
        { label: `Remove ${name}`, icon: Trash2, disabled: false, action: onRemove },
      ].map((action) => (
        <Button
          key={action.label}
          size="icon"
          variant="outline"
          title={action.label}
          aria-label={action.label}
          disabled={action.disabled}
          onClick={action.action}
        >
          <action.icon aria-hidden="true" />
        </Button>
      ))}
    </div>
  );
}
export function ContentInspector({
  section,
  selection,
  onSelect,
  onChange,
}: {
  section: ContentSection;
  selection: EditorSelection;
  onSelect: (s: EditorSelection) => void;
  onChange: (s: ContentSection, selection?: EditorSelection) => void;
}) {
  if (section.type === "commerce")
    return (
      <p className="text-muted-foreground">
        Protected: products, inventory and checkout are managed by Stripe. Add editorial sections
        below the store without changing purchase behavior.
      </p>
    );
  const select = (item: number, field?: string, group?: number) =>
    onSelect({
      sectionId: section.id,
      item,
      ...(field ? { field } : {}),
      ...(group !== undefined ? { group } : {}),
    });
  const field = selection.field;
  const layout = (
    <fieldset className="mt-6 space-y-3 border-t border-border pt-4">
      <legend className="font-semibold">Section layout</legend>
      {section.type === "photoText" && (
        <label className="block text-sm">
          Photo position
          <select
            aria-label="Photo position"
            value={section.layout?.imageSide ?? "left"}
            className="mt-2 min-h-11 w-full rounded border border-border bg-background px-3"
            onChange={(e) =>
              onChange({
                ...section,
                layout: { ...section.layout, imageSide: e.target.value as "left" | "right" },
              })
            }
          >
            <option value="left">Photo on left</option>
            <option value="right">Photo on right</option>
          </select>
        </label>
      )}
      <label className="block text-sm">
        Width
        <select
          aria-label="Section width"
          value={section.layout?.width ?? "contained"}
          className="mt-2 min-h-11 w-full rounded border border-border bg-background px-3"
          onChange={(e) =>
            onChange({
              ...section,
              layout: { ...section.layout, width: e.target.value as "contained" | "full" },
            })
          }
        >
          <option value="contained">Site width</option>
          <option value="full">Full width</option>
        </select>
      </label>
      <label className="block text-sm">
        Spacing
        <select
          aria-label="Section spacing"
          value={section.layout?.spacing ?? "default"}
          className="mt-2 min-h-11 w-full rounded border border-border bg-background px-3"
          onChange={(e) =>
            onChange({
              ...section,
              layout: {
                ...section.layout,
                spacing: e.target.value as "compact" | "default" | "generous",
              },
            })
          }
        >
          <option value="default">Site default</option>
          <option value="compact">Compact</option>
          <option value="generous">Roomy</option>
        </select>
      </label>
    </fieldset>
  );
  if (section.type === "trainers") {
    const index = selection.item;
    const trainer = index !== undefined ? section.trainers[index] : undefined;
    const patch = (values: Partial<typeof trainer>) => {
      if (index !== undefined && trainer)
        onChange({
          ...section,
          trainers: section.trainers.map((t, i) => (i === index ? { ...t, ...values } : t)),
        });
    };
    const actions =
      index !== undefined && trainer ? (
        <ItemActions
          name={trainer.name}
          index={index}
          count={section.trainers.length}
          onMove={(direction) => {
            const next = reorder(section.trainers, index, direction);
            onChange({ ...section, trainers: next }, { ...selection, item: index + direction });
          }}
          onDuplicate={() => {
            const next = [...section.trainers];
            next.splice(index + 1, 0, structuredClone(trainer));
            onChange({ ...section, trainers: next }, { ...selection, item: index + 1 });
          }}
          onRemove={() => {
            onChange(
              { ...section, trainers: section.trainers.filter((_, i) => i !== index) },
              { sectionId: section.id },
            );
          }}
        />
      ) : null;
    return (
      <div className="space-y-5">
        {trainer ? (
          <>
            {actions}
            {(!field || field === "image") && (
              <ImageField
                key={`${section.id}-${index}-${trainer.image.src}`}
                label={`${trainer.name} photo`}
                image={trainer.image}
                onChange={(image) => patch({ image })}
              />
            )}
            {(!field || field === "name") && (
              <TextField
                label="Trainer name"
                value={trainer.name}
                onChange={(name) => patch({ name })}
              />
            )}
            {(!field || field === "role") && (
              <TextField
                label="Trainer role"
                value={trainer.role}
                onChange={(role) => patch({ role })}
              />
            )}
            {(!field || field === "bio") && (
              <RichTextField
                label="Trainer bio"
                plain={trainer.bio}
                {...(trainer.richBio ? { value: trainer.richBio } : {})}
                onChange={(richBio) => patch({ richBio })}
              />
            )}
            <Button variant="outline" onClick={() => select(index ?? 0)}>
              All trainer details
            </Button>
          </>
        ) : (
          <>
            <TextField
              label="Section heading"
              value={section.heading}
              onChange={(heading) => onChange({ ...section, heading })}
            />
            {section.trainers.map((t, i) => (
              <Button
                key={i}
                variant="outline"
                className="w-full justify-start"
                onClick={() => select(i)}
              >
                {t.name}
              </Button>
            ))}
            <Button
              variant="outline"
              onClick={() =>
                onChange(
                  {
                    ...section,
                    trainers: [
                      ...section.trainers,
                      { name: "New trainer", role: "", bio: "", image: { ...placeholder } },
                    ],
                  },
                  { sectionId: section.id, item: section.trainers.length },
                )
              }
            >
              <Plus /> Add trainer
            </Button>
            {layout}
          </>
        )}
      </div>
    );
  }
  if (section.type === "testimonials") {
    const index = selection.item;
    const story = index !== undefined ? section.stories[index] : undefined;
    const patch = (values: Partial<NonNullable<typeof story>>) =>
      onChange({
        ...section,
        stories: section.stories.map((s, i) => (i === index ? { ...s, ...values } : s)),
      });
    return (
      <div className="space-y-5">
        {story && index !== undefined ? (
          <>
            <ItemActions
              name={story.name}
              index={index}
              count={section.stories.length}
              onMove={(d) =>
                onChange(
                  { ...section, stories: reorder(section.stories, index, d) },
                  { ...selection, item: index + d },
                )
              }
              onDuplicate={() => {
                const next = [...section.stories];
                next.splice(index + 1, 0, structuredClone(story));
                onChange({ ...section, stories: next }, { ...selection, item: index + 1 });
              }}
              onRemove={() =>
                onChange(
                  { ...section, stories: section.stories.filter((_, i) => i !== index) },
                  { sectionId: section.id },
                )
              }
            />
            <TextField
              label="Client name"
              value={story.name}
              onChange={(name) => patch({ name })}
            />
            <TextField
              label="Training type"
              value={story.kind}
              onChange={(kind) => patch({ kind })}
            />
            <TextAreaField
              label="Full quote"
              value={story.quote}
              onChange={(quote) => patch({ quote })}
            />
            <TextField
              label="YouTube video ID (optional)"
              value={story.videoId}
              onChange={(videoId) => patch({ videoId })}
            />
          </>
        ) : (
          <>
            <TextField
              label="Section heading"
              value={section.heading}
              onChange={(heading) => onChange({ ...section, heading })}
            />
            {section.stories.map((s, i) => (
              <Button
                key={i}
                className="w-full justify-start"
                variant="outline"
                onClick={() => select(i)}
              >
                {s.name}
              </Button>
            ))}
            <Button
              variant="outline"
              onClick={() =>
                onChange(
                  {
                    ...section,
                    stories: [
                      ...section.stories,
                      { name: "New client", kind: "", quote: "", videoId: "" },
                    ],
                  },
                  { sectionId: section.id, item: section.stories.length },
                )
              }
            >
              <Plus /> Add testimonial
            </Button>
            {layout}
          </>
        )}
      </div>
    );
  }
  if (section.type === "gallery") {
    const gi = selection.group;
    const group = gi !== undefined ? section.groups[gi] : undefined;
    const pi = selection.item;
    const photo = pi !== undefined ? group?.images[pi] : undefined;
    const patchImages = (images: ImageUse[], next?: EditorSelection) =>
      onChange(
        { ...section, groups: section.groups.map((g, i) => (i === gi ? { ...g, images } : g)) },
        next,
      );
    return (
      <div className="space-y-5">
        {group && gi !== undefined ? (
          <>
            <TextField
              label="Collection name"
              value={group.title}
              onChange={(title) =>
                onChange({
                  ...section,
                  groups: section.groups.map((g, i) => (i === gi ? { ...g, title } : g)),
                })
              }
            />
            <ItemActions
              name={group.title}
              index={gi}
              count={section.groups.length}
              onMove={(d) =>
                onChange(
                  { ...section, groups: reorder(section.groups, gi, d) },
                  { sectionId: section.id, group: gi + d },
                )
              }
              onDuplicate={() => {
                const next = [...section.groups];
                next.splice(gi + 1, 0, structuredClone(group));
                onChange({ ...section, groups: next }, { sectionId: section.id, group: gi + 1 });
              }}
              onRemove={() =>
                onChange(
                  { ...section, groups: section.groups.filter((_, i) => i !== gi) },
                  { sectionId: section.id },
                )
              }
            />
            {photo && pi !== undefined ? (
              <>
                <ItemActions
                  name={`photo ${pi + 1}`}
                  index={pi}
                  count={group.images.length}
                  onMove={(d) =>
                    patchImages(reorder(group.images, pi, d), { ...selection, item: pi + d })
                  }
                  onDuplicate={() => {
                    const next = [...group.images];
                    next.splice(pi + 1, 0, structuredClone(photo));
                    patchImages(next, { ...selection, item: pi + 1 });
                  }}
                  onRemove={() =>
                    patchImages(
                      group.images.filter((_, i) => i !== pi),
                      { sectionId: section.id, group: gi },
                    )
                  }
                />
                <ImageField
                  key={photo.src}
                  label={`Photo ${pi + 1}`}
                  image={photo}
                  onChange={(image) =>
                    patchImages(group.images.map((p, i) => (i === pi ? image : p)))
                  }
                />
              </>
            ) : (
              <>
                {group.images.map((p, i) => (
                  <Button
                    key={i}
                    variant="outline"
                    className="w-full justify-start whitespace-normal text-left"
                    onClick={() => select(i, "image", gi)}
                  >
                    Photo {i + 1}: {p.alt || "Untitled"}
                  </Button>
                ))}
                <Button
                  variant="outline"
                  onClick={() =>
                    patchImages([...group.images, { ...placeholder }], {
                      sectionId: section.id,
                      group: gi,
                      item: group.images.length,
                      field: "image",
                    })
                  }
                >
                  <Plus /> Add photo
                </Button>
              </>
            )}
          </>
        ) : (
          <>
            {section.groups.map((g, i) => (
              <Button
                key={i}
                variant="outline"
                className="w-full justify-start"
                onClick={() => onSelect({ sectionId: section.id, group: i })}
              >
                {g.title}
              </Button>
            ))}
            <Button
              variant="outline"
              onClick={() =>
                onChange(
                  {
                    ...section,
                    groups: [...section.groups, { title: "New collection", images: [] }],
                  },
                  { sectionId: section.id, group: section.groups.length },
                )
              }
            >
              <Plus /> Add collection
            </Button>
            {layout}
          </>
        )}
      </div>
    );
  }
  if (field === "image" && (section.type === "photoText" || section.type === "homeHero"))
    return (
      <ImageField
        key={section.image.src}
        label="Photo"
        image={section.image}
        onChange={(image) => onChange({ ...section, image })}
      />
    );
  if (field === "body" && (section.type === "text" || section.type === "photoText"))
    return (
      <RichTextField
        label="Text"
        plain={section.body}
        {...(section.richBody ? { value: section.richBody } : {})}
        onChange={(richBody) => onChange({ ...section, richBody })}
      />
    );
  if ((field === "heading" || field === "title") && ("heading" in section || "title" in section))
    return "heading" in section ? (
      <TextField
        label="Heading"
        value={section.heading}
        onChange={(heading) => onChange({ ...section, heading })}
      />
    ) : "title" in section ? (
      <TextField
        label="Page heading"
        value={section.title}
        onChange={(title) => onChange({ ...section, title })}
      />
    ) : null;
  if (field === "button" && (section.type === "photoText" || section.type === "cta"))
    return (
      <div className="space-y-5">
        <TextField
          label="Button label"
          value={section.buttonLabel}
          onChange={(buttonLabel) => onChange({ ...section, buttonLabel })}
        />
        <TextField
          label="Button destination"
          value={section.buttonHref}
          onChange={(buttonHref) => onChange({ ...section, buttonHref })}
        />
      </div>
    );
  if (field === "secondaryButton" && (section.type === "photoText" || section.type === "homeHero"))
    return (
      <div className="space-y-5">
        <TextField
          label="Second button label"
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
  if (field === "primaryButton" && section.type === "homeHero")
    return (
      <div className="space-y-5">
        <TextField
          label="First button label"
          value={section.primaryLabel}
          onChange={(primaryLabel) => onChange({ ...section, primaryLabel })}
        />
        <TextField
          label="First button destination"
          value={section.primaryHref}
          onChange={(primaryHref) => onChange({ ...section, primaryHref })}
        />
      </div>
    );
  return (
    <>
      <SectionFields section={section} onChange={onChange} />
      {layout}
    </>
  );
}
