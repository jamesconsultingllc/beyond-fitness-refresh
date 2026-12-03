import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { sectionLabels, type PageContent } from "@/lib/content";
import { changeSummary, type EditorSelection } from "@/lib/content-editing";
import {
  sectionTargets,
  targetJob,
  targetKey,
  type ContentTarget,
  type EditJob,
  type EditorMode,
  type TargetChange,
} from "@/lib/content-targets";
import { ImageField, TextAreaField, TextField } from "./content-fields";
import { RichTextField } from "./rich-text-field";
import { ContentViewport, type PreviewSize } from "./content-viewport";

function TargetField({
  target,
  onChange,
}: {
  target: ContentTarget;
  onChange: (selection: EditorSelection, change: TargetChange) => void;
}) {
  switch (target.kind) {
    case "image":
      return (
        <ImageField
          label={target.label}
          image={target.value}
          onChange={(value) => onChange(target.selection, { kind: "image", value })}
          onSourceChange={(value) => onChange(target.selection, { kind: "imageSource", value })}
        />
      );
    case "richText":
      return (
        <RichTextField
          label={target.label}
          plain={target.plain}
          {...(target.value ? { value: target.value } : {})}
          onChange={(value) => onChange(target.selection, { kind: "richText", value })}
        />
      );
    case "longText":
      return (
        <TextAreaField
          label={target.label}
          value={target.value}
          onChange={(value) => onChange(target.selection, { kind: "text", value })}
        />
      );
    case "text":
      return (
        <TextField
          label={target.label}
          value={target.value}
          onChange={(value) => onChange(target.selection, { kind: "text", value })}
        />
      );
  }
}

export function ContentModes({
  mode,
  content,
  liveContent,
  selection,
  onSelect,
  onChange,
  size,
  sizeControls,
  canPublish,
  onReview,
}: {
  mode: Exclude<EditorMode, "advanced">;
  content: PageContent;
  liveContent: PageContent | null;
  selection: EditorSelection;
  onSelect: (selection: EditorSelection) => void;
  onChange: (selection: EditorSelection, change: TargetChange) => void;
  size: PreviewSize;
  sizeControls: ReactNode;
  canPublish: boolean;
  onReview: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [mobilePreview, setMobilePreview] = useState(false);
  const [job, setJob] = useState<EditJob | null>(null);
  const [step, setStep] = useState<"job" | "target" | "edit" | "review">("job");
  const [focusRequest, setFocusRequest] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const fields = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const returnTarget = useRef<HTMLElement | null>(null);
  const chooser = useRef<HTMLDetailsElement>(null);
  const selectedSection = content.sections.find((section) => section.id === selection.sectionId);
  const selected =
    selectedSection &&
    sectionTargets(selectedSection).find(
      (target) =>
        targetKey(target.selection) === targetKey(selection) &&
        (mode !== "guided" || !job || targetJob(target) === job),
    );
  const groups = content.sections.map((section, index) => ({
    section,
    index,
    targets: sectionTargets(section),
  }));
  const jobs = (["text", "photo"] as const).filter((candidate) =>
    groups.some((group) => group.targets.some((target) => targetJob(target) === candidate)),
  );
  const jobNames = { text: "Edit text", photo: "Replace a photo" };

  useEffect(() => {
    if (!focusRequest) return;
    const first = fields.current?.querySelector<HTMLElement>(
      "input:not([type=file]), textarea, select",
    );
    (first ?? heading.current)?.focus();
  }, [focusRequest]);

  function choose(next: EditorSelection) {
    const outerActive = document.activeElement;
    const frame = canvas.current?.querySelector("iframe");
    returnTarget.current =
      frame && outerActive === frame
        ? (frame.contentDocument?.activeElement as HTMLElement | null)
        : outerActive instanceof HTMLElement
          ? outerActive
          : null;
    onSelect(next);
    setEditing(true);
    setMobilePreview(false);
    if (mode === "guided") setStep("edit");
    setFocusRequest((value) => value + 1);
  }
  function finish() {
    setEditing(false);
    requestAnimationFrame(() => {
      const element = returnTarget.current;
      if (element?.isConnected && !fields.current?.contains(element)) element.focus();
      else chooser.current?.querySelector("summary")?.focus();
    });
  }
  function go(next: typeof step) {
    setStep(next);
    setFocusRequest((value) => value + 1);
  }
  function targetList(filter?: EditJob, sectionId?: string) {
    return (
      <ol className="space-y-4">
        {groups
          .filter((group) => !sectionId || group.section.id === sectionId)
          .map(({ section, index, targets }) => {
            const available = targets.filter((target) => !filter || targetJob(target) === filter);
            if (!available.length) return null;
            return (
              <li key={section.id}>
                <p className="mb-2 font-semibold">
                  {index + 1}. {sectionLabels[section.type]}
                </p>
                <ul className="flex flex-wrap gap-2">
                  {available.map((target) => (
                    <li key={targetKey(target.selection)}>
                      <Button
                        type="button"
                        variant="outline"
                        className="h-auto min-h-11 whitespace-normal text-left"
                        onClick={() => choose(target.selection)}
                      >
                        {target.label}
                      </Button>
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
      </ol>
    );
  }
  const preview = (
    <div ref={canvas} className="min-w-0">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-2xl font-bold">
          {mode === "click" ? "Your page" : "Live draft preview"}
        </h2>
        {sizeControls}
      </div>
      <ContentViewport
        content={content}
        size={size}
        {...(mode === "click" ? { selection, onSelect: choose } : {})}
      />
    </div>
  );
  const focusEditor = selected ? (
    <div ref={fields}>
      <TargetField key={targetKey(selected.selection)} target={selected} onChange={onChange} />
    </div>
  ) : (
    <div>
      <p className="mb-4">Choose the text or photo you want to change.</p>
      {targetList(undefined, selectedSection?.id)}
    </div>
  );

  if (mode === "click")
    return (
      <div className="mt-5 space-y-4">
        <p className="text-sm text-muted-foreground">
          Select text or a photo on your page. You can also use the target list below with a
          keyboard or touch. Changes stay private until you publish.
        </p>
        <details ref={chooser} className="rounded-lg border border-border p-3">
          <summary className="min-h-11 cursor-pointer py-2 font-semibold">
            Choose text or photo from a list
          </summary>
          <div className="mt-3">{targetList()}</div>
        </details>
        <div
          className={`grid min-w-0 gap-5 ${editing ? "lg:grid-cols-[minmax(0,1fr)_360px]" : ""}`}
        >
          {preview}
          {editing && (
            <aside
              aria-label="Focused editing"
              className="min-w-0 rounded-lg border border-border p-4"
            >
              <div className="mb-4 flex items-start justify-between gap-3">
                <h2 ref={heading} tabIndex={-1} className="text-2xl font-bold">
                  {selected?.label ??
                    (selectedSection ? sectionLabels[selectedSection.type] : "Choose content")}
                </h2>
                <Button variant="outline" onClick={finish}>
                  Done
                </Button>
              </div>
              {focusEditor}
            </aside>
          )}
        </div>
        <p className="text-sm text-muted-foreground">
          For sections, links, video settings, page style and other detailed changes, choose
          Advanced.
        </p>
      </div>
    );

  if (mode === "form")
    return (
      <div className="mt-5 space-y-4">
        <p className="text-sm text-muted-foreground">
          Edit the cards in page order. The preview uses the same draft. Links, videos, page
          settings and section tools are in Advanced.
        </p>
        <div className="flex gap-2 lg:hidden" role="group" aria-label="Form and preview view">
          <Button
            variant={mobilePreview ? "outline" : "default"}
            aria-pressed={!mobilePreview}
            aria-controls="mode-form-fields"
            onClick={() => setMobilePreview(false)}
          >
            Edit fields
          </Button>
          <Button
            variant={mobilePreview ? "default" : "outline"}
            aria-pressed={mobilePreview}
            aria-controls="mode-form-preview"
            onClick={() => setMobilePreview(true)}
          >
            Show preview
          </Button>
        </div>
        <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div
            id="mode-form-fields"
            className={`${mobilePreview ? "hidden" : "block"} min-w-0 space-y-5 lg:block`}
          >
            {groups.map(({ section, index, targets }) => (
              <section
                key={section.id}
                aria-labelledby={`form-section-${section.id}`}
                className="min-w-0 space-y-5 rounded-lg border border-border p-4"
              >
                <h2 id={`form-section-${section.id}`} className="text-2xl font-bold">
                  {index + 1}. {sectionLabels[section.type]}
                </h2>
                {section.type === "commerce" ? (
                  <p>
                    Protected: products, stock and checkout stay in Stripe. No purchase settings can
                    be changed here.
                  </p>
                ) : (
                  targets.map((target) =>
                    target.kind === "image" ? (
                      <details
                        key={targetKey(target.selection)}
                        className="rounded border border-border p-3"
                      >
                        <summary className="min-h-11 cursor-pointer py-2 font-semibold">
                          {target.label}
                        </summary>
                        <div className="pt-3">
                          <TargetField target={target} onChange={onChange} />
                        </div>
                      </details>
                    ) : (
                      <TargetField
                        key={targetKey(target.selection)}
                        target={target}
                        onChange={onChange}
                      />
                    ),
                  )
                )}
              </section>
            ))}
          </div>
          <div
            id="mode-form-preview"
            className={`${mobilePreview ? "block" : "hidden"} min-w-0 self-start lg:sticky lg:top-4 lg:block`}
          >
            {preview}
          </div>
        </div>
      </div>
    );

  const steps = ["job", "target", "edit", "review"] as const;
  const stepNames = {
    job: "Choose a job",
    target: "Choose content",
    edit: "Make your change",
    review: "Review your draft",
  };
  return (
    <div className="mt-5 space-y-5">
      <ol aria-label="Editing steps" className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        {steps.map((value, index) => (
          <li
            key={value}
            aria-current={step === value ? "step" : undefined}
            className={step === value ? "font-bold" : "text-muted-foreground"}
          >
            {index + 1}. {stepNames[value]}
          </li>
        ))}
      </ol>
      <h2 ref={heading} tabIndex={-1} className="text-2xl font-bold">
        {stepNames[step]}
      </h2>
      {step === "job" && (
        <>
          <p>
            Only jobs supported by this page are shown. Use Advanced for links, video settings,
            layout and section changes.
          </p>
          <div className="flex flex-wrap gap-3">
            {jobs.map((value) => (
              <Button
                key={value}
                variant="outline"
                onClick={() => {
                  setJob(value);
                  go("target");
                }}
              >
                {jobNames[value]}
              </Button>
            ))}
          </div>
          {!jobs.length && <p>This page has no editable text or photos.</p>}
        </>
      )}
      {step === "target" && (
        <>
          <p>{job ? jobNames[job] : "Choose a job"}: choose one target.</p>
          {targetList(job ?? undefined)}
          <Button variant="outline" onClick={() => go("job")}>
            Back to jobs
          </Button>
        </>
      )}
      {step === "edit" && (
        <>
          <p className="text-sm text-muted-foreground">
            {selectedSection ? sectionLabels[selectedSection.type] : "Content"} /{" "}
            {selected?.label ?? "Target no longer available. Choose another target."}
          </p>
          {selected && focusEditor}
          <div className="flex flex-wrap gap-3">
            <Button variant="outline" onClick={() => go("target")}>
              Back to content
            </Button>
            <Button disabled={!selected} onClick={() => go("review")}>
              Review draft
            </Button>
          </div>
        </>
      )}
      {step === "review" && (
        <>
          <p>
            Review the whole draft, including edits made in other layouts. Nothing is published by
            finishing a guided job.
          </p>
          <ul className="list-disc space-y-2 pl-5">
            {changeSummary(liveContent, content).map((change, index) => (
              <li key={index}>{change}</li>
            ))}
          </ul>
          {preview}
          <div className="flex flex-wrap gap-3">
            <Button variant="outline" onClick={() => go("edit")}>
              Back to editing
            </Button>
            <Button variant="outline" onClick={() => go("job")}>
              Make another change
            </Button>
            <Button disabled={!canPublish} onClick={onReview}>
              Review & publish
            </Button>
          </div>
          {!canPublish && (
            <p className="text-sm text-muted-foreground">
              Publishing requires a saved, valid draft. Check the save status above; resolve any
              errors first.
            </p>
          )}
        </>
      )}
    </div>
  );
}
