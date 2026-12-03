import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Route } from "@/routes/admin/content/$pageId";
import { RichTextField } from "@/components/admin/rich-text-field";
import { ContentRenderer } from "@/components/content/ContentRenderer";
import { editorModePreference, sectionTargets, targetJob } from "@/lib/content-targets";
import type { EditorSelection } from "@/lib/content-editing";
import type { EditorPayload, PageContent, RichText } from "@/lib/content";
import * as api from "@/lib/content-api";
import { AdminApiError } from "@/lib/admin-api";

vi.mock("@/lib/content-api");
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  Link: ({ children }: { children: ReactNode }) => <a href="#">{children}</a>,
}));
vi.mock("@/components/admin/content-viewport", () => ({
  ContentViewport: ({
    content,
    onSelect,
  }: {
    content: PageContent;
    onSelect?: (selection: EditorSelection) => void;
  }) => (
    <div>
      <output data-testid="shared-preview">{JSON.stringify(content)}</output>
      {onSelect && (
        <button onClick={() => onSelect({ sectionId: "header", field: "title" })}>
          Select page heading
        </button>
      )}
    </div>
  ),
}));

const original: PageContent = {
  title: "Test page",
  slug: "/pages/editor-modes-test",
  description: "Mode testing",
  navigation: false,
  sections: [
    { id: "header", type: "header", eyebrow: "", title: "Original heading", intro: "" },
    { id: "text", type: "text", heading: "Our story", body: "Original text" },
    {
      id: "trainers",
      type: "trainers",
      heading: "Our team",
      trainers: [
        {
          name: "First trainer",
          role: "Coach",
          bio: "Biography",
          richBio: [{ type: "paragraph", children: [{ text: "Formatted biography", bold: true }] }],
          image: {
            src: "https://example.com/first.jpg",
            alt: "First trainer",
            fit: "cover",
            focalX: 20,
            focalY: 30,
          },
        },
        {
          name: "Second trainer",
          role: "Coach",
          bio: "Second biography",
          image: {
            src: "https://example.com/second.jpg",
            alt: "Second trainer",
            fit: "contain",
            focalX: 50,
            focalY: 50,
          },
        },
      ],
    },
  ],
};
let backend: EditorPayload;
beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  backend = {
    user: "test",
    page: {
      id: "test",
      title: original.title,
      slug: original.slug,
      existing: false,
      hasDraft: false,
      draftRevision: 0,
      liveVersion: 1,
      updatedAt: null,
    },
    content: structuredClone(original),
    liveContent: structuredClone(original),
    draftContent: null,
    versions: [],
  };
  vi.spyOn(Route, "useParams").mockReturnValue({ pageId: "test" });
  vi.spyOn(Route, "useSearch").mockReturnValue({});
  vi.mocked(api.fetchEditorPage).mockImplementation(async () => structuredClone(backend));
  vi.mocked(api.saveDraft).mockImplementation(async (_id, content, expectedRevision) => {
    expect(expectedRevision).toBe(backend.page.draftRevision);
    backend = {
      ...backend,
      content: structuredClone(content),
      draftContent: structuredClone(content),
      page: { ...backend.page, hasDraft: true, draftRevision: expectedRevision + 1 },
    };
    return structuredClone(backend);
  });
  vi.mocked(api.publishDraft).mockImplementation(async (_id, revision) => {
    expect(revision).toBe(backend.page.draftRevision);
    backend = {
      ...backend,
      liveContent: backend.content,
      draftContent: null,
      page: { ...backend.page, hasDraft: false, draftRevision: revision + 1, liveVersion: 2 },
    };
    return { version: 2, slug: backend.page.slug, publishedAt: "2026-12-03T00:00:00Z" };
  });
  vi.mocked(api.verifyPublished).mockResolvedValue({ confirmed: true, publicUrl: original.slug });
  vi.mocked(api.fetchContentMedia).mockResolvedValue({ sources: [] });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function open() {
  const Page = Route.options.component!;
  const result = render(<Page />);
  await screen.findByLabelText("Editing layout");
  return result;
}
function layout(value: string) {
  fireEvent.change(screen.getByLabelText("Editing layout"), { target: { value } });
}
function preview() {
  return JSON.parse(screen.getAllByTestId("shared-preview")[0]!.textContent!) as PageContent;
}
async function saved() {
  await screen.findByText("Saved · private draft", {}, { timeout: 3500 });
}

describe("one draft across editor layouts", () => {
  it("defaults to click, keeps unsaved changes and undo/redo across all four modes", async () => {
    await open();
    expect(screen.getByLabelText("Editing layout")).toHaveValue("click");
    const opener = screen.getByRole("button", { name: "Select page heading" });
    opener.focus();
    fireEvent.click(opener);
    expect(screen.getByLabelText("Page heading")).toHaveFocus();
    fireEvent.change(screen.getByLabelText("Page heading"), { target: { value: "Edited in A" } });
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(opener).toHaveFocus());
    layout("form");
    expect(screen.getByLabelText("Page heading")).toHaveValue("Edited in A");
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getByLabelText("Page heading")).toHaveValue("Original heading");
    fireEvent.click(screen.getByRole("button", { name: "Redo" }));
    layout("guided");
    fireEvent.click(screen.getByRole("button", { name: "Edit text" }));
    fireEvent.click(screen.getByRole("button", { name: "Page heading" }));
    expect(screen.getByLabelText("Page heading")).toHaveValue("Edited in A");
    layout("advanced");
    expect(screen.getByRole("complementary", { name: "Page outline" })).toBeInTheDocument();
    expect(screen.getByLabelText("Page heading")).toHaveValue("Edited in A");
    expect(preview().sections[0]).toMatchObject({ title: "Edited in A" });
    expect(backend.liveContent).toEqual(original);
    expect(api.publishDraft).not.toHaveBeenCalled();
    await saved();
    expect(backend.content.sections[0]).toMatchObject({ title: "Edited in A" });
    expect(api.saveDraft).toHaveBeenCalledTimes(1);
  });

  it("remembers a valid choice on reload and ignores invalid stored preferences", async () => {
    localStorage.setItem(editorModePreference, "__proto__");
    const first = await open();
    expect(screen.getByLabelText("Editing layout")).toHaveValue("click");
    layout("guided");
    expect(localStorage.getItem(editorModePreference)).toBe("guided");
    first.unmount();
    await open();
    expect(screen.getByLabelText("Editing layout")).toHaveValue("guided");
    expect(api.saveDraft).not.toHaveBeenCalled();
  });

  it("still switches layouts when browser preference storage is blocked", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("Blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("Blocked");
    });
    await open();
    layout("form");
    expect(screen.getByLabelText("Editing layout")).toHaveValue("form");
    expect(screen.getByLabelText("Page heading")).toHaveValue("Original heading");
  });

  it("filters photo jobs and never offers generated thumbnails or Shop purchasing targets", async () => {
    backend.content = {
      ...original,
      sections: [
        original.sections[0]!,
        { id: "video", type: "video", heading: "Watch us", youtubeId: "abc123" },
        { id: "store", type: "commerce" },
      ],
    };
    await open();
    layout("guided");
    expect(screen.queryByRole("button", { name: "Replace a photo" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Edit text" }));
    expect(screen.queryByText(/checkout/i)).not.toBeInTheDocument();
    expect(sectionTargets({ id: "store", type: "commerce" })).toEqual([]);
    layout("form");
    expect(screen.getByText(/Protected: products, stock and checkout/)).toBeInTheDocument();
  });

  it("filters guided photo targets, preserves per-use crops and unrelated rich biographies", async () => {
    await open();
    layout("guided");
    fireEvent.click(screen.getByRole("button", { name: "Replace a photo" }));
    expect(screen.queryByRole("button", { name: "Page heading" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "First trainer photo" }));
    fireEvent.change(screen.getByLabelText("Photo web address"), {
      target: { value: "https://example.com/replacement.jpg" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Use link" }));
    fireEvent.change(screen.getByLabelText("Photo description (alt text)"), {
      target: { value: "New portrait" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Review draft" }));
    const trainers = preview().sections[2];
    expect(trainers).toMatchObject({
      trainers: [
        {
          image: {
            src: "https://example.com/replacement.jpg",
            alt: "New portrait",
            focalX: 20,
            focalY: 30,
          },
          richBio: [{ children: [{ bold: true }] }],
        },
        { image: { src: "https://example.com/second.jpg" } },
      ],
    });
    expect(backend.liveContent).toEqual(original);
    fireEvent.click(screen.getByRole("button", { name: "Back to editing" }));
    expect(screen.getByLabelText("Photo description (alt text)")).toHaveValue("New portrait");
  });

  it("keeps form edits while toggling the mobile preview", async () => {
    await open();
    layout("form");
    fireEvent.change(screen.getByLabelText("Page heading"), { target: { value: "Mobile edit" } });
    const show = screen.getByRole("button", { name: "Show preview" });
    show.focus();
    fireEvent.click(show);
    expect(show).toHaveAttribute("aria-pressed", "true");
    expect(show).toHaveFocus();
    expect(preview().sections[0]).toMatchObject({ title: "Mobile edit" });
    fireEvent.click(screen.getByRole("button", { name: "Edit fields" }));
    expect(screen.getByLabelText("Page heading")).toHaveValue("Mobile edit");
  });

  it("applies an upload finishing after a mode switch without overwriting newer text or crop edits", async () => {
    let finishUpload!: (src: string) => void;
    vi.mocked(api.uploadContentImage).mockImplementation(
      () =>
        new Promise((resolve) => {
          finishUpload = resolve;
        }),
    );
    await open();
    layout("guided");
    fireEvent.click(screen.getByRole("button", { name: "Replace a photo" }));
    fireEvent.click(screen.getByRole("button", { name: "First trainer photo" }));
    fireEvent.change(screen.getByLabelText("Upload First trainer photo"), {
      target: { files: [new File(["test"], "portrait.jpg", { type: "image/jpeg" })] },
    });
    layout("form");
    fireEvent.change(screen.getByLabelText("Trainer 1 name"), {
      target: { value: "Updated trainer" },
    });
    const photoDetails = screen
      .getByText("Updated trainer photo", { selector: "summary" })
      .closest("details")!;
    fireEvent.click(
      within(photoDetails).getByText("Updated trainer photo", { selector: "summary" }),
    );
    fireEvent.change(within(photoDetails).getByLabelText("Important part: left to right"), {
      target: { value: "41" },
    });
    fireEvent.change(within(photoDetails).getByLabelText("Photo description (alt text)"), {
      target: { value: "New description" },
    });
    await act(async () => finishUpload("r2:123e4567-e89b-42d3-a456-426614174000.jpg"));
    expect(preview().sections[2]).toMatchObject({
      trainers: [
        {
          name: "Updated trainer",
          image: {
            src: "r2:123e4567-e89b-42d3-a456-426614174000.jpg",
            alt: "New description",
            focalX: 41,
          },
        },
        { name: "Second trainer", image: { src: "https://example.com/second.jpg" } },
      ],
    });
  });

  it("keeps save errors and pending content across layout switches, blocking publish", async () => {
    vi.mocked(api.saveDraft).mockRejectedValue(new Error("Cannot save this draft"));
    await open();
    layout("form");
    fireEvent.change(screen.getByLabelText("Page heading"), { target: { value: "Retain me" } });
    await screen.findByText("Cannot save this draft", {}, { timeout: 3500 });
    layout("guided");
    expect(screen.getByText("Cannot save this draft")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Review & publish" })).toBeDisabled();
    layout("form");
    expect(screen.getByLabelText("Page heading")).toHaveValue("Retain me");
    expect(api.publishDraft).not.toHaveBeenCalled();
  });

  it("keeps a late upload as a new private draft when the saved revision is being published", async () => {
    let finishUpload!: (src: string) => void;
    let finishPublish!: () => Promise<void>;
    vi.mocked(api.uploadContentImage).mockImplementation(
      () =>
        new Promise((resolve) => {
          finishUpload = resolve;
        }),
    );
    const publishSaved = vi.mocked(api.publishDraft).getMockImplementation()!;
    vi.mocked(api.publishDraft).mockImplementation(
      (id, revision) =>
        new Promise((resolve) => {
          finishPublish = async () => {
            resolve(await publishSaved(id, revision));
          };
        }),
    );
    await open();
    layout("guided");
    fireEvent.click(screen.getByRole("button", { name: "Replace a photo" }));
    fireEvent.click(screen.getByRole("button", { name: "First trainer photo" }));
    fireEvent.change(screen.getByLabelText("Upload First trainer photo"), {
      target: { files: [new File(["test"], "portrait.jpg", { type: "image/jpeg" })] },
    });
    layout("form");
    fireEvent.change(screen.getByLabelText("Page heading"), {
      target: { value: "Saved before upload" },
    });
    await saved();
    fireEvent.click(screen.getByRole("button", { name: "Review & publish" }));
    fireEvent.click(screen.getByRole("button", { name: "Publish saved revision" }));
    await screen.findByText("Publishing…");
    await act(async () => finishUpload("r2:123e4567-e89b-42d3-a456-426614174000.jpg"));
    await act(async () => finishPublish());
    await saved();
    expect(api.saveDraft).toHaveBeenCalledTimes(2);
    expect(backend.liveContent?.sections[2]).toMatchObject({
      trainers: [
        { image: { src: "https://example.com/first.jpg" } },
        { image: { src: "https://example.com/second.jpg" } },
      ],
    });
    expect(backend.draftContent?.sections[2]).toMatchObject({
      trainers: [
        { image: { src: "r2:123e4567-e89b-42d3-a456-426614174000.jpg" } },
        { image: { src: "https://example.com/second.jpg" } },
      ],
    });
  });

  it("retains concurrent-edit review and cannot publish over the newer revision", async () => {
    vi.mocked(api.saveDraft).mockRejectedValue(
      new AdminApiError("Another editor saved first", 409),
    );
    await open();
    layout("form");
    fireEvent.change(screen.getByLabelText("Page heading"), { target: { value: "My draft" } });
    await screen.findByRole("dialog", { name: "Another editor saved first" }, { timeout: 3500 });
    expect(screen.getByText("My unsaved draft")).toBeInTheDocument();
    expect(screen.getByText("Newer saved draft")).toBeInTheDocument();
    expect(api.publishDraft).not.toHaveBeenCalled();
  });

  it("requires saved whole-draft review and an explicit confirmation before publishing", async () => {
    await open();
    layout("form");
    fireEvent.change(screen.getByLabelText("Page heading"), {
      target: { value: "Ready to publish" },
    });
    expect(screen.getByRole("button", { name: "Review & publish" })).toBeDisabled();
    await saved();
    layout("guided");
    fireEvent.click(screen.getByRole("button", { name: "Edit text" }));
    fireEvent.click(screen.getByRole("button", { name: "Page heading" }));
    fireEvent.click(screen.getByRole("button", { name: "Review draft" }));
    expect(screen.getByText("Update text, images or layout in Page header")).toBeInTheDocument();
    expect(api.publishDraft).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole("button", { name: "Review & publish" }).at(-1)!);
    const dialog = screen.getByRole("dialog", { name: "Review before publishing" });
    expect(api.publishDraft).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Publish saved revision" }));
    await screen.findByText("Published to preview · page confirmed");
    expect(api.publishDraft).toHaveBeenCalledExactlyOnceWith("test", 1);
    expect(backend.liveContent?.sections[0]).toMatchObject({ title: "Ready to publish" });
  });
});

describe("accessible shared editing controls", () => {
  it("formats paragraph two without changing paragraph one and restores textarea focus", () => {
    function RichEditor() {
      const [value, setValue] = useState<RichText>();
      return (
        <>
          <RichTextField
            label="Biography"
            plain={"First paragraph\n\nSecond paragraph"}
            {...(value ? { value } : {})}
            onChange={setValue}
          />
          <output data-testid="rich-value">{JSON.stringify(value)}</output>
        </>
      );
    }
    render(<RichEditor />);
    const second = screen.getByLabelText("Biography paragraph 2") as HTMLTextAreaElement;
    second.focus();
    second.setSelectionRange(0, 6);
    const bold = screen.getByRole("button", {
      name: "Bold selected text in Biography paragraph 2",
    });
    bold.focus();
    fireEvent.click(bold);
    expect(JSON.parse(screen.getByTestId("rich-value").textContent!)).toEqual([
      { type: "paragraph", children: [{ text: "First paragraph" }] },
      { type: "paragraph", children: [{ text: "Second", bold: true }, { text: " paragraph" }] },
    ]);
    expect(second).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Remove Biography paragraph 2" }));
    expect(screen.getByLabelText("Biography paragraph 1")).toHaveFocus();
  });

  it("exposes native edit buttons rather than repurposing visitor links and excludes the store", () => {
    const select = vi.fn();
    const content: PageContent = {
      ...original,
      sections: [
        original.sections[0]!,
        {
          id: "cta",
          type: "cta",
          heading: "Join us",
          text: "",
          buttonLabel: "Contact",
          buttonHref: "/contact",
        },
        { id: "store", type: "commerce" },
      ],
    };
    const { container } = render(
      <ContentRenderer content={content} mode="draft" onSelectTarget={select} />,
    );
    expect(container.querySelector('a[href="/contact"]')?.closest("[inert]")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Edit Call to action section" }));
    expect(select).toHaveBeenCalledWith({ sectionId: "cta" });
    expect(screen.queryByRole("button", { name: /Edit.*store/i })).not.toBeInTheDocument();
    expect(sectionTargets(content.sections[1]!).map(targetJob)).toEqual(["text", "text", "text"]);
  });

  it("selects the second gallery use even when two photos share the same source", () => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
    const select = vi.fn();
    const image = {
      src: "https://example.com/reused.jpg",
      alt: "Reused photo",
      fit: "cover" as const,
      focalX: 50,
      focalY: 50,
    };
    const content: PageContent = {
      ...original,
      sections: [
        original.sections[0]!,
        {
          id: "gallery",
          type: "gallery",
          groups: [{ title: "Photos", images: [image, { ...image, focalX: 20 }] }],
        },
      ],
    };
    const { container } = render(
      <ContentRenderer content={content} mode="draft" onSelectTarget={select} />,
    );
    const secondImage = container.querySelectorAll<HTMLImageElement>(
      '[data-edit-group="0"] img',
    )[1]!;
    vi.spyOn(secondImage, "getBoundingClientRect").mockReturnValue({
      x: 100,
      y: 100,
      width: 100,
      height: 100,
      top: 100,
      left: 100,
      bottom: 200,
      right: 200,
      toJSON: () => ({}),
    });
    fireEvent.click(screen.getByRole("button", { name: "Edit Gallery section" }), {
      detail: 1,
      clientX: 150,
      clientY: 150,
    });
    expect(select).toHaveBeenCalledWith({
      sectionId: "gallery",
      group: 0,
      item: 1,
      field: "image",
    });
    vi.unstubAllGlobals();
  });
});
