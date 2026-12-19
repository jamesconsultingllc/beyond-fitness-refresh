import { useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SectionLibrary } from "../../apps/admin/src/components/admin/section-library";
import { ContentRenderer } from "@bpf/ui/content/ContentRenderer";
import { newSection, validatePageContent, type ContentSection } from "@bpf/content/content";
import { seedPages } from "@bpf/content/content-seeds";
import { protectedReason } from "@bpf/content/content-editing";

afterEach(cleanup);

describe("section library", () => {
  it("can insert every reusable section used by the site at the requested position", () => {
    const insert = vi.fn();
    render(<SectionLibrary position={2} onClose={vi.fn()} onInsert={insert} />);
    const buttons = within(screen.getByRole("dialog"))
      .getAllByRole("button")
      .filter((button) => button.textContent !== "Close");
    const reusableTypes = new Set(
      Object.values(seedPages).flatMap((page) =>
        page.sections.filter((section) => !protectedReason(section)).map((section) => section.type),
      ),
    );
    reusableTypes.add("text");
    buttons.forEach((button) => fireEvent.click(button));
    const sections = insert.mock.calls.map(([section]) => section as ContentSection);
    expect(new Set(sections.map((section) => section.type))).toEqual(reusableTypes);
    expect(sections).toHaveLength(reusableTypes.size);
    sections.forEach((section) => {
      expect(
        validatePageContent({
          title: "New page",
          slug: "/pages/new-page",
          description: "A new page",
          navigation: false,
          sections: [newSection("header", "header"), section],
        }).sections[1],
      ).toEqual(section);
    });
    expect(insert.mock.calls.every(([, position]) => position === 2)).toBe(true);
    expect(new Set(sections.map((section) => section.id)).size).toBe(sections.length);
  });

  it("inserts Scripture and renders the edited verse and reference in the shared renderer", () => {
    const insert = vi.fn();
    const view = render(<SectionLibrary position={1} onClose={vi.fn()} onInsert={insert} />);
    fireEvent.click(screen.getByRole("button", { name: /^Scripture / }));
    const section: ContentSection = insert.mock.calls[0]?.[0];
    expect(section.type).toBe("scripture");
    view.unmount();
    if (section.type !== "scripture") throw new Error("Expected Scripture");
    const content = validatePageContent({
      title: "New page",
      slug: "/pages/new-page",
      description: "A new page",
      navigation: false,
      sections: [
        newSection("header", "header"),
        { ...section, text: "An edited verse", reference: "An edited reference" },
      ],
    });
    render(<ContentRenderer content={content} />);
    const scripture = screen.getByRole("complementary", { name: "Scripture" });
    expect(within(scripture).getByText("An edited verse")).toBeInTheDocument();
    expect(within(scripture).getByText("An edited reference")).toBeInTheDocument();
  });

  it("creates independent pricing defaults without modifying site configuration", () => {
    const first = newSection("pricing", "first");
    const second = newSection("pricing", "second");
    if (first.type !== "pricing" || second.type !== "pricing") throw new Error("Expected Pricing");
    first.packages[0]!.plans[0]!.halfHour = "$1";
    expect(second.packages[0]?.plans[0]?.halfHour).not.toBe("$1");
    expect(
      seedPages["pricing"]?.sections.find((section) => section.type === "pricing"),
    ).toMatchObject({ packages: second.packages });
  });

  it("returns keyboard focus to the insertion button after Escape dismissal", async () => {
    function Picker() {
      const [position, setPosition] = useState<number | null>(null);
      return (
        <>
          <button onClick={() => setPosition(1)}>Add section</button>
          <SectionLibrary
            position={position}
            onClose={() => setPosition(null)}
            onInsert={vi.fn()}
          />
        </>
      );
    }
    render(<Picker />);
    const opener = screen.getByRole("button", { name: "Add section" });
    opener.focus();
    fireEvent.click(opener);
    const scripture = screen.getByRole("button", { name: /^Scripture / });
    scripture.focus();
    fireEvent.keyDown(scripture, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(opener).toHaveFocus());
  });
});
