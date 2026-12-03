import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Eye, History, Monitor, Plus, Save, Smartphone, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ContentRenderer } from "@/components/content/ContentRenderer";
import { PageSettings, SectionFields } from "@/components/admin/content-fields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { newSection, sectionLabels, themeContrastErrors, type ContentSection, type EditorPayload, type PageContent } from "@/lib/content";
import { fetchEditorPage, fetchVersion, publishDraft, restoreVersion, saveDraft, verifyPublished } from "@/lib/content-api";
import { indexableHosts } from "@/lib/site";

type NewSectionType = "header" | "text" | "photoText" | "trainers" | "testimonials" | "gallery" | "cta";

export const Route = createFileRoute("/admin/content/$pageId")({
  validateSearch: (search: Record<string, unknown>): { history?: boolean } => (search["history"] === true || search["history"] === "true") ? { history: true } : {},
  head: () => ({ meta: [{ title: "Edit website page | Beyond Physical Fitness" }, { name: "robots", content: "noindex, nofollow" }, { name: "description", content: "Visually edit, preview, and publish a website page." }, { property: "og:title", content: "Edit website page | Beyond Physical Fitness" }, { property: "og:description", content: "Private website content editor." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: PageEditor,
});

function PageEditor() {
  const { pageId } = Route.useParams();
  const search = Route.useSearch();
  const [payload, setPayload] = useState<EditorPayload | null>(null);
  const [content, setContent] = useState<PageContent | null>(null);
  const [selected, setSelected] = useState("settings");
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState("Loading page…");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [viewport, setViewport] = useState<"desktop" | "phone">("desktop");
  const [mobileView, setMobileView] = useState<"preview" | "sections" | "fields">("fields");
  const [previewOpen, setPreviewOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(Boolean(search["history"]));
  const [historyContent, setHistoryContent] = useState<PageContent | null>(null);
  const [historyVersion, setHistoryVersion] = useState<number | null>(null);
  const [publicUrl, setPublicUrl] = useState("");
  const [publishedVersion, setPublishedVersion] = useState<number | null>(null);

  const applyPayload = useCallback((next: EditorPayload) => {
    setPayload(next);
    setContent(next.content);
    setDirty(false);
    setStatus(next.page.hasDraft ? "Draft saved" : next.page.liveVersion ? "Live" : "Draft saved");
    setError("");
  }, []);
  const load = useCallback(async () => {
    try {
      applyPayload(await fetchEditorPage(pageId));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The page could not be loaded.");
    }
  }, [applyPayload, pageId]);
  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!dirty) return;
      event.preventDefault();
      event.returnValue = "";
    };
    const links = (event: MouseEvent) => {
      if (!dirty || event.defaultPrevented || event.button !== 0) return;
      const anchor = (event.target as HTMLElement).closest("a");
      if (anchor && !window.confirm("You have unsaved changes. Leave without saving them?")) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", links, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", links, true);
    };
  }, [dirty]);

  function update(next: PageContent) {
    setContent(next);
    setDirty(true);
    setStatus("Unsaved changes");
    setPublishedVersion(null);
  }
  function updateSection(next: ContentSection) {
    if (!content) return;
    update({ ...content, sections: content.sections.map((section) => section.id === next.id ? next : section) });
  }
  async function save() {
    if (!payload || !content) return;
    setBusy(true);
    setStatus("Saving draft…");
    try {
      applyPayload(await saveDraft(pageId, content, payload.page.draftRevision));
      setStatus("Draft saved");
      toast.success("Draft saved. The public page has not changed.");
    } catch (cause) {
      setStatus("Unsaved changes");
      setError(cause instanceof Error ? cause.message : "The draft could not be saved.");
    } finally { setBusy(false); }
  }
  async function checkPublished(id: string, version: number) {
    try {
      const result = await verifyPublished(id, version);
      setPublicUrl(result.publicUrl);
      if (result.confirmed) {
        const production = indexableHosts.includes(window.location.hostname);
        setStatus(production ? "Your page is live" : "Published to preview");
      } else {
        setStatus("Version saved, but public visibility cannot be confirmed yet");
      }
    } catch (cause) {
      setStatus("Version saved, but public visibility cannot be confirmed yet");
      setError(cause instanceof Error ? cause.message : "Could not check the public page.");
    }
  }
  async function publish() {
    if (!payload || !content || dirty || !payload.page.hasDraft) return;
    setBusy(true);
    setStatus("Publishing…");
    setError("");
    try {
      const result = await publishDraft(pageId, payload.page.draftRevision);
      setPublishedVersion(result.version);
      setPublicUrl(result.slug);
      const next = await fetchEditorPage(pageId);
      applyPayload(next);
      setPublishedVersion(result.version);
      setPublicUrl(result.slug);
      await checkPublished(pageId, result.version);
      toast.success(`Version ${result.version} published. Checking the public page.`);
    } catch (cause) {
      setStatus("Publish failed; the previous public version is unchanged");
      setError(cause instanceof Error ? cause.message : "The page could not be published.");
    } finally { setBusy(false); }
  }
  async function previewVersion(version: number) {
    setBusy(true);
    try {
      const result = await fetchVersion(pageId, version);
      setHistoryContent(result.content);
      setHistoryVersion(version);
    } catch (cause) { toast.error(cause instanceof Error ? cause.message : "Version could not be loaded"); }
    finally { setBusy(false); }
  }
  async function restore(version: number) {
    if (!payload) return;
    if ((dirty || payload.page.hasDraft) && !window.confirm("Replace the current draft with this version? The public page will not change.")) return;
    setBusy(true);
    try {
      applyPayload(await restoreVersion(pageId, version, payload.page.draftRevision));
      setStatus("Version restored as a draft");
      setHistoryOpen(false);
      setHistoryContent(null);
      toast.success("Version restored as a draft. Review it, then publish when ready.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Version could not be restored"); }
    finally { setBusy(false); }
  }
  function moveSection(id: string, direction: -1 | 1) {
    if (!content || payload?.page.existing) return;
    const index = content.sections.findIndex((section) => section.id === id);
    const destination = index + direction;
    if (index < 0 || destination < 0 || destination >= content.sections.length) return;
    const sections = [...content.sections];
    [sections[index], sections[destination]] = [sections[destination]!, sections[index]!];
    update({ ...content, sections });
  }
  const selectedSection = useMemo(() => content?.sections.find((section) => section.id === selected), [content, selected]);
  const contrastErrors = content?.theme ? themeContrastErrors(content.theme) : [];

  if (error && !payload) return <div role="alert" className="rounded-lg border border-destructive p-5"><h1 className="text-3xl font-bold uppercase">Website content unavailable</h1><p className="mt-3">{error}</p><button type="button" className="btn-outline mt-5" onClick={() => { setError(""); void load(); }}>Try again</button></div>;
  if (!payload || !content) return <p role="status">Loading website editor…</p>;

  return (
    <section aria-labelledby="editor-heading" className="-mx-2 sm:-mx-4">
      <div className="flex flex-wrap items-start justify-between gap-4 px-2 sm:px-4">
        <div><Link to="/admin/content" className="text-sm text-copper underline underline-offset-4">Website content</Link><h1 id="editor-heading" className="mt-2 text-4xl font-bold uppercase">{payload.page.title}</h1><p className="mt-1 text-sm text-muted-foreground">{payload.page.slug} · Version {payload.page.liveVersion || "not published"}</p></div>
        <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" onClick={() => setPreviewOpen(true)}><Eye aria-hidden="true" /> Preview</Button><Button type="button" variant="outline" onClick={() => setHistoryOpen(true)}><History aria-hidden="true" /> History</Button><Button type="button" variant="outline" disabled={busy || !dirty} onClick={() => void save()}><Save aria-hidden="true" /> Save draft</Button><Button type="button" disabled={busy || dirty || !payload.page.hasDraft || contrastErrors.length > 0} onClick={() => void publish()}>Publish</Button></div>
      </div>
      <div className="mx-2 mt-4 rounded-md border border-border bg-card p-3 sm:mx-4" role="status" aria-live="polite"><p className="font-semibold">{status}</p>{publicUrl && publishedVersion !== null && <div className="mt-2 flex flex-wrap gap-3"><a href={publicUrl} target="_blank" rel="noopener noreferrer" className="text-copper underline underline-offset-4">View page<span className="sr-only"> (opens in new tab)</span></a><button type="button" className="text-copper underline underline-offset-4" onClick={() => void checkPublished(pageId, publishedVersion)}>Recheck</button></div>}{error && <p role="alert" className="mt-2 text-destructive">{error}</p>}</div>

      <div className="mx-2 mt-4 flex gap-2 lg:hidden sm:mx-4" aria-label="Editor view">{(["preview", "sections", "fields"] as const).map((view) => <Button key={view} type="button" size="sm" variant={mobileView === view ? "default" : "outline"} aria-pressed={mobileView === view} onClick={() => setMobileView(view)}>{view === "fields" ? "Edit fields" : view[0]!.toUpperCase() + view.slice(1)}</Button>)}</div>
      <div className="mt-4 grid gap-5 px-2 sm:px-4 lg:grid-cols-[220px_minmax(0,1fr)_380px]">
        <aside aria-label="Sections in page order" className={`${mobileView === "sections" ? "block" : "hidden"} h-fit rounded-xl border border-border bg-card p-4 lg:block`}>
          <h2 className="text-2xl font-bold uppercase">Sections</h2><button type="button" onClick={() => { setSelected("settings"); setMobileView("fields"); }} className={`mt-3 min-h-11 w-full rounded-md px-3 text-left font-semibold ${selected === "settings" ? "bg-accent text-copper" : ""}`}>Page settings & style</button>
          <ol className="mt-3 space-y-2">{content.sections.map((section, index) => <li key={section.id} className="rounded-md border border-border p-2"><button type="button" className={`min-h-11 w-full text-left text-sm font-semibold ${selected === section.id ? "text-copper" : ""}`} onClick={() => { setSelected(section.id); setMobileView("fields"); }}>{index + 1}. {sectionLabels[section.type]}</button>{!payload.page.existing && <div className="mt-1 flex gap-1"><Button type="button" size="icon" variant="ghost" aria-label={`Move ${sectionLabels[section.type]} up`} disabled={index === 0} onClick={() => moveSection(section.id, -1)}><ArrowUp aria-hidden="true" /></Button><Button type="button" size="icon" variant="ghost" aria-label={`Move ${sectionLabels[section.type]} down`} disabled={index === content.sections.length - 1} onClick={() => moveSection(section.id, 1)}><ArrowDown aria-hidden="true" /></Button><Button type="button" size="icon" variant="ghost" aria-label={`Remove ${sectionLabels[section.type]}`} disabled={content.sections.length === 1} onClick={() => { if (window.confirm("Remove this section from the draft?")) { update({ ...content, sections: content.sections.filter((item) => item.id !== section.id) }); setSelected("settings"); } }}><Trash2 aria-hidden="true" /></Button></div>}</li>)}</ol>
          {!payload.page.existing && <div className="mt-4 border-t border-border pt-4"><label htmlFor="new-section" className="text-sm font-semibold">Add a pre-styled section</label><select id="new-section" className="mt-2 min-h-11 w-full rounded-md border border-border bg-background px-2"><option value="text">Text</option><option value="photoText">Photo with text</option><option value="trainers">Trainer cards</option><option value="testimonials">Testimonials</option><option value="gallery">Gallery</option><option value="cta">Call to action</option><option value="header">Page header</option></select><Button type="button" variant="outline" className="mt-2 w-full" onClick={() => { const select = document.getElementById("new-section") as HTMLSelectElement; const section = newSection(select.value as NewSectionType, crypto.randomUUID()); update({ ...content, sections: [...content.sections, section] }); setSelected(section.id); }}><Plus aria-hidden="true" /> Add section</Button></div>}
        </aside>
        <div className={`${mobileView === "preview" ? "block" : "hidden"} min-w-0 lg:block`}>
          <div className="mb-3 flex items-center justify-between gap-3"><h2 className="text-2xl font-bold uppercase">Draft preview</h2><div className="flex gap-2" aria-label="Preview width"><Button type="button" size="icon" variant={viewport === "desktop" ? "default" : "outline"} aria-label="Desktop preview" aria-pressed={viewport === "desktop"} onClick={() => setViewport("desktop")}><Monitor aria-hidden="true" /></Button><Button type="button" size="icon" variant={viewport === "phone" ? "default" : "outline"} aria-label="Phone preview" aria-pressed={viewport === "phone"} onClick={() => setViewport("phone")}><Smartphone aria-hidden="true" /></Button></div></div>
          <div className={`mx-auto max-h-[75vh] overflow-auto border border-border bg-background ${viewport === "phone" ? "max-w-[390px]" : "w-full"}`}><ContentRenderer content={content} mode="draft" selectedSectionId={selected} onSelectSection={(id) => { setSelected(id); setMobileView("fields"); }} /></div>
        </div>
        <aside aria-label="Editing fields" className={`${mobileView === "fields" ? "block" : "hidden"} h-fit max-h-[85vh] overflow-y-auto rounded-xl border border-border bg-card p-5 lg:block`}>
          <h2 className="mb-5 text-2xl font-bold uppercase">{selectedSection ? sectionLabels[selectedSection.type] : "Page settings & style"}</h2>{selectedSection ? <SectionFields section={selectedSection} onChange={updateSection} /> : <PageSettings content={content} onChange={update} existing={payload.page.existing} />}
        </aside>
      </div>

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}><DialogContent className="max-h-[95dvh] w-[calc(100%-1rem)] max-w-7xl overflow-y-auto p-3 pt-12"><DialogTitle>Preview: {content.title}</DialogTitle><DialogDescription>This includes unsaved changes. Nothing changes publicly until you save and publish.</DialogDescription><ContentRenderer content={content} mode="draft" /></DialogContent></Dialog>
      <Dialog open={historyOpen} onOpenChange={(open) => { setHistoryOpen(open); if (!open) { setHistoryContent(null); setHistoryVersion(null); } }}><DialogContent className="max-h-[95dvh] w-[calc(100%-1rem)] max-w-7xl overflow-y-auto p-4 pt-12"><DialogTitle>Version history</DialogTitle><DialogDescription>The last three published versions are retained. Restoring creates a draft and never changes the public page.</DialogDescription><div className="grid gap-5 lg:grid-cols-[280px_minmax(0,1fr)]"><ol className="space-y-3">{payload.versions.map((version) => <li key={version.version} className="rounded-md border border-border p-3"><p className="font-semibold">Version {version.version} {version.live && <span className="text-copper">· Live</span>}</p><p className="mt-1 text-sm text-muted-foreground">{new Date(version.publishedAt).toLocaleString()}<br />{version.publishedBy}</p><div className="mt-3 flex flex-wrap gap-2"><Button type="button" size="sm" variant="outline" onClick={() => void previewVersion(version.version)}>Preview</Button><Button type="button" size="sm" variant="outline" onClick={() => void restore(version.version)}>Restore as draft</Button></div></li>)}</ol><div>{historyContent && <div className="border border-border"><p className="bg-card p-3 font-semibold">Version {historyVersion} preview</p><ContentRenderer content={historyContent} mode="draft" /></div>}</div></div></DialogContent></Dialog>
    </section>
  );
}
