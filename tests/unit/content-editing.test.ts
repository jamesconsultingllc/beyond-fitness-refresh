import { describe, expect, it } from "vitest";
import {
  movePageSection,
  recordEdit,
  undoEdit,
  redoEdit,
  reorder,
  reviewConflict,
  protectedReason,
  type EditHistory,
} from "@bpf/content/content-editing";
import {
  imageUseSchema,
  validatePageContent,
  richTextSchema,
  type PageContent,
} from "@bpf/content/content";
const page = (): PageContent => ({
  title: "About",
  slug: "/about",
  description: "About the trainers",
  navigation: true,
  sections: [
    { id: "header", type: "header", eyebrow: "", title: "About", intro: "" },
    {
      id: "trainers",
      type: "trainers",
      heading: "Meet the trainers",
      trainers: [
        {
          name: "Natasha",
          role: "Trainer",
          bio: "First biography",
          image: {
            src: "https://example.com/natasha.jpg",
            alt: "Natasha",
            fit: "cover",
            focalX: 20,
            focalY: 30,
          },
        },
        {
          name: "Q",
          role: "Trainer",
          bio: "Second biography",
          image: {
            src: "https://example.com/q.jpg",
            alt: "Q",
            fit: "cover",
            focalX: 40,
            focalY: 50,
          },
        },
      ],
    },
    {
      id: "story",
      type: "testimonials",
      heading: "Client stories",
      stories: [{ name: "Yolanda", kind: "Training", quote: "Great training", videoId: "" }],
    },
  ],
});
describe("photo address validation", () => {
  const photo = (src: string) => ({ src, alt: "", fit: "cover", focalX: 50, focalY: 50 });

  it("rejects https addresses without a real host, and keeps saved photo paths with spaces", () => {
    for (const src of ["https://", "https://exa mple.com/a.jpg", "https://?x"]) {
      expect(imageUseSchema.safeParse(photo(src)).success, src).toBe(false);
    }
    for (const src of [
      "https://img1.wsimg.com/isteam/ip/a/Fitness%20Studio%20(2).jpg/:/rs=w:1400",
      "https://img1.wsimg.com/isteam/ip/a/Fitness Studio.jpg",
      "r2:123e4567-e89b-42d3-a456-426614174000.jpg",
    ]) {
      expect(imageUseSchema.safeParse(photo(src)).success, src).toBe(true);
    }
  });
});
describe("visual editor composition and recovery", () => {
  it("keeps Stripe products and checkout protected on Shop, rejects removal, movement and copies on other pages", () => {
    const shop: PageContent = {
      ...page(),
      slug: "/shop",
      sections: [
        page().sections[0] ?? {
          id: "header",
          type: "header",
          title: "Shop",
          eyebrow: "",
          intro: "",
        },
        { id: "store", type: "commerce" },
        { id: "text", type: "text", heading: "News", body: "" },
      ],
    };
    expect(validatePageContent(shop, true).sections[1]?.type).toBe("commerce");
    expect(movePageSection(shop, "store", 1)).toEqual(shop);
    expect(() =>
      validatePageContent(
        { ...shop, sections: shop.sections.filter((s) => s.id !== "store") },
        true,
      ),
    ).toThrow(/protected store/);
    expect(() =>
      validatePageContent({ ...shop, sections: reorder(shop.sections, 1, 1) }, true),
    ).toThrow(/protected store/);
    expect(() => validatePageContent({ ...shop, slug: "/about" }, true)).toThrow(
      /only available on Shop/,
    );
  });
  it("existing About pages accept inserted, moved, and removed editorial sections at the same URL", () => {
    const draft = page();
    draft.sections.splice(2, 0, {
      id: "new-story",
      type: "testimonials",
      heading: "New stories",
      stories: [],
    });
    expect(validatePageContent(draft, true).slug).toBe("/about");
    const moved = movePageSection(draft, "new-story", -1);
    expect(moved.sections.map((s) => s.id)).toEqual(["header", "new-story", "trainers", "story"]);
    expect(
      validatePageContent(
        { ...moved, sections: moved.sections.filter((s) => s.id !== "story") },
        true,
      ).sections.length,
    ).toBe(3);
  });
  it("the page heading cannot be moved below other sections or duplicated", () => {
    expect(movePageSection(page(), "header", 1).sections[0]?.id).toBe("header");
    expect(() =>
      validatePageContent({ ...page(), sections: reorder(page().sections, 0, 1) }, true),
    ).toThrow(/page heading/);
    expect(
      protectedReason(page().sections[0] ?? { id: "x", type: "text", heading: "x", body: "" }),
    ).toMatch(/heading/);
  });
  it("undo restores the exact removed trainer and crop; redo removes that same item", () => {
    const original = page();
    const section = original.sections[1];
    if (section?.type !== "trainers") throw new Error("Missing trainer fixture");
    const draft = structuredClone(original);
    const changed = draft.sections[1];
    if (changed?.type !== "trainers") throw new Error("Missing trainer fixture");
    changed.trainers.splice(0, 1);
    const initial: EditHistory = {
      past: [],
      present: { content: original, selection: { sectionId: "trainers", item: 0, field: "image" } },
      future: [],
    };
    const removed = recordEdit(initial, { content: draft, selection: { sectionId: "trainers" } });
    const undone = undoEdit(removed);
    expect(undone.present).toEqual(initial.present);
    expect(redoEdit(undone).present.content).toEqual(draft);
    expect(section.trainers[0]?.image.focalX).toBe(20);
  });
  it("moving a selected repeated item changes that item rather than the last one", () => {
    expect(reorder(["Natasha", "Q", "Third trainer"], 0, 1)).toEqual([
      "Q",
      "Natasha",
      "Third trainer",
    ]);
  });
  it("combines independent two-tab edits without losing either change", () => {
    const base = page();
    const mine = page();
    const latest = page();
    mine.sections[1] = { id: "trainers", type: "trainers", heading: "Our team", trainers: [] };
    latest.description = "New search description";
    const review = reviewConflict(base, mine, latest);
    expect(review.conflicts).toEqual([]);
    expect(review.merge({}).description).toBe("New search description");
    expect(review.merge({}).sections[1]).toMatchObject({ heading: "Our team" });
  });
  it("overlapping two-tab edits require a choice and retain the unchosen source unchanged", () => {
    const base = page();
    const mine = page();
    const latest = page();
    mine.sections[2] = { id: "story", type: "testimonials", heading: "Mine", stories: [] };
    latest.sections[2] = { id: "story", type: "testimonials", heading: "Theirs", stories: [] };
    const review = reviewConflict(base, mine, latest);
    expect(review.conflicts).toEqual(["story"]);
    expect(review.merge({ story: "mine" }).sections[2]).toMatchObject({ heading: "Mine" });
    expect(latest.sections[2]).toMatchObject({ heading: "Theirs" });
  });
  it("validates structured formatting and rejects executable rich-text links", () => {
    expect(
      richTextSchema.parse([
        {
          type: "paragraph",
          children: [{ text: "Training", bold: true, italic: true, href: "/contact" }],
        },
      ])[0]?.children[0]?.bold,
    ).toBe(true);
    expect(() =>
      richTextSchema.parse([
        { type: "paragraph", children: [{ text: "Bad", href: "javascript:alert(1)" }] },
      ]),
    ).toThrow();
    expect(() =>
      richTextSchema.parse([
        { type: "paragraph", children: [{ text: "Bad", href: "/\\evil.example" }] },
      ]),
    ).toThrow();
  });
});
