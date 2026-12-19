import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  History,
  Monitor,
  PanelLeft,
  PanelRight,
  Plus,
  Redo2,
  Save,
  Smartphone,
  Tablet,
  Trash2,
  Undo2,
} from "lucide-react";
import { toast } from "sonner";
import { PageSettings } from "../../../components/admin/content-fields";
import { ContentInspector } from "../../../components/admin/content-inspector";
import { ContentViewport, type PreviewSize } from "../../../components/admin/content-viewport";
import { SectionLibrary } from "../../../components/admin/section-library";
import { Button } from "@bpf/ui/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@bpf/ui/ui/dialog";
import {
  sectionLabels,
  themeContrastErrors,
  type ContentSection,
  type EditorPayload,
  type PageContent,
} from "@bpf/content/content";
import {
  changeSummary,
  duplicateSection,
  movePageSection,
  protectedReason,
  recordEdit,
  redoEdit,
  reviewConflict,
  sameContent,
  undoEdit,
  type EditHistory,
  type EditorSelection,
} from "@bpf/content/content-editing";
import {
  fetchEditorPage,
  fetchVersion,
  publishDraft,
  restoreVersion,
  saveDraft,
  verifyPublished,
} from "../../../lib/content-api";
import { AdminApiError } from "../../../lib/admin-api";
import { indexableHosts, siteOrigins } from "@bpf/shared/site";

export const Route = createFileRoute("/admin/content/$pageId")({
  validateSearch: (search: Record<string, unknown>): { history?: boolean } =>
    search["history"] === true || search["history"] === "true" ? { history: true } : {},
  head: () => ({
    meta: [
      { title: "Edit website page | Beyond Physical Fitness" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "description", content: "Visually edit, preview, and publish a website page." },
      { property: "og:title", content: "Edit website page | Beyond Physical Fitness" },
      { property: "og:description", content: "Private website content editor." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PageEditor,
});

function PageEditor() {
  const { pageId } = Route.useParams();
  const search = Route.useSearch();
  const [payload, setPayload] = useState<EditorPayload | null>(null);
  const [history, setHistory] = useState<EditHistory | null>(null);
  const historyRef = useRef<EditHistory | null>(null);
  const saved = useRef<PageContent | null>(null);
  const saving = useRef(false);
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState("Loading page…");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [viewport, setViewport] = useState<PreviewSize>("desktop");
  const [mobileView, setMobileView] = useState<"canvas" | "outline" | "inspector">("canvas");
  const [outlineOpen, setOutlineOpen] = useState(true);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(Boolean(search["history"]));
  const [historyContent, setHistoryContent] = useState<PageContent | null>(null);
  const [addPosition, setAddPosition] = useState<number | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [conflict, setConflict] = useState<EditorPayload | null>(null);
  const [choices, setChoices] = useState<Record<string, "mine" | "latest">>({});
  const [publicUrl, setPublicUrl] = useState("");
  const [publishedVersion, setPublishedVersion] = useState<number | null>(null);
  const content = history?.present.content;
  const selection = history?.present.selection ?? { sectionId: "settings" };
  const selectedSection = content?.sections.find((s) => s.id === selection.sectionId);

  const installHistory = useCallback((next: EditHistory) => {
    historyRef.current = next;
    setHistory(next);
    setDirty(!sameContent(saved.current, next.present.content));
  }, []);
  const applyPayload = useCallback(
    (next: EditorPayload) => {
      saved.current = next.content;
      setPayload(next);
      installHistory({
        past: [],
        present: { content: next.content, selection: { sectionId: "settings" } },
        future: [],
      });
      setError("");
      setSaveFailed(false);
      setStatus(
        next.page.hasDraft
          ? "Saved · private draft"
          : `Published version ${next.page.liveVersion} · visibility not yet checked`,
      );
    },
    [installHistory],
  );
  const load = useCallback(async () => {
    try {
      applyPayload(await fetchEditorPage(pageId));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The page could not be loaded.");
    }
  }, [applyPayload, pageId]);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (dirty || saving.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [dirty]);

  function select(next: EditorSelection) {
    const current = historyRef.current;
    if (current) installHistory({ ...current, present: { ...current.present, selection: next } });
    setInspectorOpen(true);
    setMobileView("inspector");
  }
  function update(
    next: PageContent,
    nextSelection = historyRef.current?.present.selection ?? selection,
  ) {
    const current = historyRef.current;
    if (!current) return;
    installHistory(recordEdit(current, { content: next, selection: nextSelection }));
    setStatus("Unsaved changes");
    setSaveFailed(false);
    setError("");
  }
  function updateSection(next: ContentSection, nextSelection?: EditorSelection) {
    const current = historyRef.current?.present.content;
    if (!current) return;
    update(
      { ...current, sections: current.sections.map((s) => (s.id === next.id ? next : s)) },
      nextSelection ?? selection,
    );
  }
  function undo() {
    const current = historyRef.current;
    if (current) {
      const next = undoEdit(current);
      installHistory(next);
      setStatus(
        sameContent(saved.current, next.present.content)
          ? "Saved · private draft"
          : "Undo applied · saving draft",
      );
      setSaveFailed(false);
    }
  }
  function redo() {
    const current = historyRef.current;
    if (current) {
      const next = redoEdit(current);
      installHistory(next);
      setStatus(
        sameContent(saved.current, next.present.content)
          ? "Saved · private draft"
          : "Redo applied · saving draft",
      );
      setSaveFailed(false);
    }
  }

  async function save() {
    const snapshot = historyRef.current?.present.content;
    if (!payload || !snapshot || saving.current || conflict) return;
    saving.current = true;
    setBusy(true);
    setStatus("Saving…");
    setError("");
    try {
      const next = await saveDraft(pageId, snapshot, payload.page.draftRevision);
      saved.current = next.content;
      setPayload(next);
      const changedMeanwhile = !sameContent(historyRef.current?.present.content, snapshot);
      setDirty(changedMeanwhile);
      setSaveFailed(false);
      setStatus(changedMeanwhile ? "Unsaved changes" : "Saved · private draft");
    } catch (cause) {
      setSaveFailed(true);
      setStatus("Save failed · your changes are still here");
      setError(cause instanceof Error ? cause.message : "The draft could not be saved.");
      if (cause instanceof AdminApiError && cause.status === 409) {
        try {
          setConflict(await fetchEditorPage(pageId));
          setChoices({});
        } catch {
          /* retain current work and error */
        }
      }
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    if (!dirty || busy || saveFailed || conflict) return;
    const timeout = window.setTimeout(() => void saveRef.current(), 1200);
    return () => window.clearTimeout(timeout);
  }, [content, dirty, busy, saveFailed, conflict]);

  async function checkPublished(version: number) {
    try {
      const result = await verifyPublished(pageId, version);
      setPublicUrl(result.publicUrl);
      setStatus(
        result.confirmed
          ? indexableHosts.includes(new URL(siteOrigins.public).hostname)
            ? "Live · public page confirmed"
            : "Published to preview · page confirmed"
          : "Published; visibility not yet confirmed",
      );
    } catch {
      setStatus("Published; visibility not yet confirmed");
    }
  }
  async function publish() {
    if (!payload || dirty || !payload.page.hasDraft || busy) return;
    setReviewOpen(false);
    setBusy(true);
    setStatus("Publishing…");
    setError("");
    let result: { version: number; slug: string };
    try {
      result = await publishDraft(pageId, payload.page.draftRevision);
    } catch (cause) {
      setStatus("Publish failed · previous public version unchanged");
      setError(cause instanceof Error ? cause.message : "Could not publish.");
      setBusy(false);
      return;
    }
    // A successful write is not a failed publish when refresh/verification is unavailable.
    saved.current = content ?? null;
    setDirty(false);
    setPublishedVersion(result.version);
    setPublicUrl(result.slug);
    setPayload((previous) =>
      previous
        ? {
            ...previous,
            page: {
              ...previous.page,
              liveVersion: result.version,
              draftRevision: previous.page.draftRevision + 1,
              hasDraft: false,
            },
            liveContent: content ?? previous.content,
          }
        : previous,
    );
    setStatus("Published; visibility not yet confirmed");
    try {
      const next = await fetchEditorPage(pageId);
      setPayload(next);
      saved.current = next.content;
    } catch {
      /* Recheck must never publish again. */
    }
    await checkPublished(result.version);
    setBusy(false);
  }
  async function restore(version: number) {
    if (!payload || busy) return;
    if (
      (dirty || payload.page.hasDraft) &&
      !window.confirm(
        "Replace this private draft with the selected version? The public page will not change.",
      )
    )
      return;
    setBusy(true);
    try {
      applyPayload(await restoreVersion(pageId, version, payload.page.draftRevision));
      setHistoryOpen(false);
      setStatus("Saved · version restored as a private draft");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not restore the version.");
    } finally {
      setBusy(false);
    }
  }
  function downloadWork() {
    if (!content) return;
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(content, null, 2)], { type: "application/json" }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${pageId}-unsaved-draft.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  }
  const conflictReview =
    content && conflict && saved.current
      ? reviewConflict(saved.current, content, conflict.content)
      : null;
  function resolveConflict() {
    if (!conflict || !conflictReview) return;
    const next = conflictReview.merge(choices);
    saved.current = conflict.content;
    setPayload(conflict);
    setConflict(null);
    setSaveFailed(false);
    setError("");
    update(next);
    setStatus("Reviewed changes · saving combined draft");
  }
  if (error && !payload)
    return (
      <div role="alert">
        <h1 className="text-3xl font-bold">Website content unavailable</h1>
        <p>{error}</p>
        <Button variant="outline" onClick={() => void load()}>
          Try again
        </Button>
      </div>
    );
  if (!payload || !content || !history) return <p role="status">Loading website editor…</p>;
  const contrastErrors = content.theme ? themeContrastErrors(content.theme) : [];
  const selectedName =
    selectedSection && "heading" in selectedSection
      ? selectedSection.heading
      : selectedSection
        ? sectionLabels[selectedSection.type]
        : "Page settings";
  const trainerName =
    selectedSection?.type === "trainers" && selection.item !== undefined
      ? selectedSection.trainers[selection.item]?.name
      : undefined;
  const breadcrumb = [
    content.title,
    selectedName,
    trainerName,
    selection.field ? (selection.field === "image" ? "Photo" : selection.field) : undefined,
  ]
    .filter(Boolean)
    .join(" › ");
  const sizes = (
    <div className="flex gap-1" role="group" aria-label="Preview size">
      {(
        [
          { size: "phone", icon: Smartphone },
          { size: "tablet", icon: Tablet },
          { size: "desktop", icon: Monitor },
        ] as const
      ).map((item) => (
        <Button
          key={item.size}
          size="icon"
          variant={viewport === item.size ? "default" : "outline"}
          title={`${item.size} preview`}
          aria-label={`${item.size[0]?.toUpperCase()}${item.size.slice(1)} preview`}
          aria-pressed={viewport === item.size}
          onClick={() => setViewport(item.size)}
        >
          <item.icon aria-hidden="true" />
        </Button>
      ))}
    </div>
  );
  return (
    <section aria-labelledby="editor-heading" className="min-w-0">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            to="/admin/content"
            className="text-sm text-copper underline"
            onClick={(event) => {
              if (dirty && !window.confirm("Leave with unsaved changes?")) event.preventDefault();
            }}
          >
            Website content
          </Link>
          <h1 id="editor-heading" className="mt-2 text-4xl font-bold uppercase">
            {payload.page.title}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {payload.page.slug} · Published version {payload.page.liveVersion || "none"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="icon"
            variant="outline"
            aria-label="Undo"
            title="Undo"
            disabled={!history.past.length || busy}
            onClick={undo}
          >
            <Undo2 />
          </Button>
          <Button
            size="icon"
            variant="outline"
            aria-label="Redo"
            title="Redo"
            disabled={!history.future.length || busy}
            onClick={redo}
          >
            <Redo2 />
          </Button>
          <Button variant="outline" onClick={() => setPreviewOpen(true)}>
            <Eye /> Preview
          </Button>
          <Button variant="outline" onClick={() => setHistoryOpen(true)}>
            <History /> History
          </Button>
          <Button
            variant="outline"
            disabled={busy || !dirty || Boolean(conflict)}
            onClick={() => void save()}
          >
            <Save /> {dirty || busy ? "Save now" : "Saved"}
          </Button>
          <Button
            disabled={
              busy ||
              dirty ||
              !payload.page.hasDraft ||
              contrastErrors.length > 0 ||
              Boolean(conflict)
            }
            onClick={() => setReviewOpen(true)}
          >
            Review & publish
          </Button>
        </div>
      </header>
      <div className="mt-4 border-y border-border py-3" role="status" aria-live="polite">
        <p className="font-semibold">{status}</p>
        {error && (
          <p className="mt-2 text-destructive" role="alert">
            {error}
          </p>
        )}
        {(publishedVersion !== null || payload.page.liveVersion > 0) && (
          <div className="mt-2 flex gap-3">
            <a
              href={siteOrigins.public + (publicUrl || payload.page.slug)}
              target="_blank"
              rel="noopener noreferrer"
              className="text-copper underline"
            >
              View public page<span className="sr-only"> (opens in new tab)</span>
            </a>
            <Button
              variant="link"
              className="h-auto p-0"
              onClick={() => void checkPublished(publishedVersion ?? payload.page.liveVersion)}
            >
              Recheck
            </Button>
          </div>
        )}
      </div>
      <div className="mt-4 flex gap-2 lg:hidden" role="group" aria-label="Editor views">
        {(["outline", "canvas", "inspector"] as const).map((view) => (
          <Button
            key={view}
            variant={mobileView === view ? "default" : "outline"}
            onClick={() => setMobileView(view)}
          >
            {view[0]?.toUpperCase()}
            {view.slice(1)}
          </Button>
        ))}
      </div>
      <div className="my-4 flex items-center justify-between gap-2">
        <p
          className="min-w-0 break-words text-sm text-muted-foreground"
          aria-label="Current selection"
        >
          {breadcrumb}
        </p>
        <div className="hidden gap-1 lg:flex">
          <Button
            size="icon"
            variant="outline"
            title="Toggle page outline"
            aria-label="Toggle page outline"
            aria-pressed={outlineOpen}
            onClick={() => setOutlineOpen(!outlineOpen)}
          >
            <PanelLeft />
          </Button>
          <Button
            size="icon"
            variant="outline"
            title="Toggle inspector"
            aria-label="Toggle inspector"
            aria-pressed={inspectorOpen}
            onClick={() => setInspectorOpen(!inspectorOpen)}
          >
            <PanelRight />
          </Button>
        </div>
      </div>
      <div
        className={`grid min-w-0 gap-4 ${outlineOpen && inspectorOpen ? "lg:grid-cols-[200px_minmax(0,1fr)_320px]" : outlineOpen ? "lg:grid-cols-[200px_minmax(0,1fr)]" : inspectorOpen ? "lg:grid-cols-[minmax(0,1fr)_320px]" : "lg:grid-cols-1"}`}
      >
        <aside
          aria-label="Page outline"
          className={`${mobileView === "outline" ? "block" : "hidden"} ${outlineOpen ? "lg:block" : "lg:hidden"} min-w-0 max-h-[80vh] overflow-y-auto border-r border-border pr-3`}
        >
          <h2 className="text-2xl font-bold uppercase">Page outline</h2>
          <Button
            variant="ghost"
            className="mt-3 w-full justify-start"
            onClick={() => select({ sectionId: "settings" })}
          >
            Page settings
          </Button>
          <ol className="mt-3 space-y-3">
            {content.sections.map((section, index) => (
              <li key={section.id} className="border-t border-border pt-2">
                <Button
                  variant={selection.sectionId === section.id ? "secondary" : "ghost"}
                  className="h-auto min-h-11 w-full justify-start whitespace-normal text-left"
                  onClick={() => select({ sectionId: section.id })}
                >
                  {index + 1}. {sectionLabels[section.type]}
                </Button>
                {protectedReason(section) && (
                  <p className="px-2 text-xs text-muted-foreground">
                    Protected: {protectedReason(section)}
                  </p>
                )}
                <div className="flex flex-wrap gap-1">
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Move ${sectionLabels[section.type]} up`}
                    disabled={
                      index <= 1 ||
                      section.type === "commerce" ||
                      content.sections[index - 1]?.type === "commerce" ||
                      busy
                    }
                    onClick={() => update(movePageSection(content, section.id, -1))}
                  >
                    <ArrowUp />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Move ${sectionLabels[section.type]} down`}
                    disabled={
                      index === 0 ||
                      section.type === "commerce" ||
                      content.sections[index + 1]?.type === "commerce" ||
                      index === content.sections.length - 1 ||
                      busy
                    }
                    onClick={() => update(movePageSection(content, section.id, 1))}
                  >
                    <ArrowDown />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Duplicate ${sectionLabels[section.type]}`}
                    disabled={Boolean(protectedReason(section)) || busy}
                    onClick={() => {
                      const copy = duplicateSection(section, crypto.randomUUID());
                      const next = [...content.sections];
                      next.splice(index + 1, 0, copy);
                      update({ ...content, sections: next }, { sectionId: copy.id });
                    }}
                  >
                    <Copy />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Remove ${sectionLabels[section.type]}`}
                    disabled={Boolean(protectedReason(section)) || busy}
                    onClick={() =>
                      update(
                        {
                          ...content,
                          sections: content.sections.filter((s) => s.id !== section.id),
                        },
                        { sectionId: "settings" },
                      )
                    }
                  >
                    <Trash2 />
                  </Button>
                </div>
                {section.type === "trainers" && (
                  <ol className="ml-3 border-l border-border pl-2">
                    {section.trainers.map((trainer, i) => (
                      <li key={i}>
                        <Button
                          variant="ghost"
                          className="h-auto min-h-11 w-full justify-start whitespace-normal text-left"
                          onClick={() => select({ sectionId: section.id, item: i })}
                        >
                          {trainer.name}
                        </Button>
                        <Button
                          variant="link"
                          className="min-h-11"
                          onClick={() => select({ sectionId: section.id, item: i, field: "image" })}
                        >
                          Photo
                        </Button>
                        <Button
                          variant="link"
                          className="min-h-11"
                          onClick={() => select({ sectionId: section.id, item: i, field: "bio" })}
                        >
                          Biography
                        </Button>
                      </li>
                    ))}
                  </ol>
                )}
                <div className="flex flex-wrap gap-1">
                  {index > 0 && section.type !== "commerce" && (
                    <Button size="sm" variant="link" onClick={() => setAddPosition(index)}>
                      <Plus /> Above
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="link"
                    disabled={content.sections[index + 1]?.type === "commerce"}
                    onClick={() => setAddPosition(index + 1)}
                  >
                    <Plus /> Below
                  </Button>
                </div>
              </li>
            ))}
          </ol>
        </aside>
        <div className={`${mobileView === "canvas" ? "block" : "hidden"} min-w-0 lg:block`}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-2xl font-bold uppercase">Edit canvas</h2>
            {sizes}
          </div>
          <ContentViewport
            content={content}
            size={viewport}
            selection={selection}
            onSelect={select}
          />
          <Button
            className="mt-3"
            variant="outline"
            onClick={() => setAddPosition(content.sections.length)}
          >
            <Plus /> Add section here
          </Button>
        </div>
        <aside
          aria-label="Contextual inspector"
          className={`${mobileView === "inspector" ? "block" : "hidden"} ${inspectorOpen ? "lg:block" : "lg:hidden"} min-w-0 max-h-[85vh] overflow-y-auto border-l border-border pl-4`}
        >
          <h2 className="mb-4 break-words text-2xl font-bold uppercase">
            {selection.field === "image" ? `${trainerName ?? ""} photo` : selectedName}
          </h2>
          {selectedSection ? (
            <ContentInspector
              section={selectedSection}
              selection={selection}
              onSelect={select}
              onChange={updateSection}
            />
          ) : (
            <PageSettings content={content} onChange={update} existing={payload.page.existing} />
          )}
        </aside>
      </div>
      <SectionLibrary
        position={addPosition}
        onClose={() => setAddPosition(null)}
        onInsert={(section, position) => {
          const next = [...content.sections];
          next.splice(Math.max(1, position), 0, section);
          update({ ...content, sections: next }, { sectionId: section.id });
          setAddPosition(null);
          setInspectorOpen(true);
          setMobileView("inspector");
        }}
      />
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-h-[95dvh] w-[calc(100%-1rem)] max-w-7xl overflow-y-auto [scrollbar-gutter:stable]">
          <DialogTitle>Visitor preview: {content.title}</DialogTitle>
          <DialogDescription>
            Private preview including unsaved changes. Links open separately.
          </DialogDescription>
          {sizes}
          <ContentViewport content={content} size={viewport} interactive />
        </DialogContent>
      </Dialog>
      <Dialog open={reviewOpen} onOpenChange={setReviewOpen}>
        <DialogContent>
          <DialogTitle>Review before publishing</DialogTitle>
          <DialogDescription>
            Publish this entire saved draft to {payload.page.slug}. This changes the page for
            visitors in this environment.
          </DialogDescription>
          <ul className="max-h-72 list-disc space-y-2 overflow-y-auto pl-5">
            {changeSummary(payload.liveContent, content).map((change, i) => (
              <li key={i}>{change}</li>
            ))}
          </ul>
          <Button disabled={busy || dirty} onClick={() => void publish()}>
            Publish saved revision
          </Button>
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(conflict)} onOpenChange={() => {}}>
        <DialogContent className="max-h-[90dvh] max-w-5xl overflow-y-auto">
          <DialogTitle>Another editor saved first</DialogTitle>
          <DialogDescription>
            Your work is still here. Compare both drafts and choose overlapping changes; independent
            edits will be combined.
          </DialogDescription>
          <Button variant="outline" onClick={downloadWork}>
            Download my unsaved work
          </Button>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <h3 className="mb-2 font-semibold">My unsaved draft</h3>
              <ContentViewport content={content} size="phone" />
            </div>
            {conflict && (
              <div>
                <h3 className="mb-2 font-semibold">Newer saved draft</h3>
                <ContentViewport content={conflict.content} size="phone" />
              </div>
            )}
          </div>
          {conflictReview?.conflicts.map((id) => (
            <fieldset key={id} className="border-t border-border pt-3">
              <legend className="font-semibold">
                {id === "order"
                  ? "Section order"
                  : id === "settings"
                    ? "Page settings"
                    : sectionLabels[content.sections.find((s) => s.id === id)?.type ?? "text"]}
              </legend>
              {(["mine", "latest"] as const).map((choice) => (
                <label key={choice} className="mr-4 inline-flex min-h-11 items-center gap-2">
                  <input
                    type="radio"
                    name={`conflict-${id}`}
                    checked={choices[id] === choice}
                    onChange={() => setChoices((previous) => ({ ...previous, [id]: choice }))}
                  />
                  {choice === "mine" ? "Use my change" : "Use newer change"}
                </label>
              ))}
            </fieldset>
          ))}
          <Button
            disabled={conflictReview?.conflicts.some((id) => !choices[id])}
            onClick={resolveConflict}
          >
            Save reviewed combination
          </Button>
        </DialogContent>
      </Dialog>
      <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
        <DialogContent className="max-h-[95dvh] w-[calc(100%-1rem)] max-w-6xl overflow-y-auto [scrollbar-gutter:stable]">
          <DialogTitle>Published version history</DialogTitle>
          <DialogDescription>
            The current public revision and its two predecessors. Restore creates a private draft.
          </DialogDescription>
          <div className="grid gap-5 lg:grid-cols-[250px_minmax(0,1fr)]">
            <ol className="space-y-3">
              {payload.versions.map((version) => (
                <li key={version.version} className="rounded border border-border p-3">
                  <p className="font-semibold">
                    Version {version.version}
                    {version.live ? " · Current public revision" : ""}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {new Date(version.publishedAt).toLocaleString()}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        void fetchVersion(pageId, version.version)
                          .then((r) => setHistoryContent(r.content))
                          .catch(() => toast.error("Version could not load."))
                      }
                    >
                      Preview version
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => void restore(version.version)}
                    >
                      Restore as draft
                    </Button>
                  </div>
                </li>
              ))}
            </ol>
            <div>
              {historyContent && <ContentViewport content={historyContent} size={viewport} />}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
