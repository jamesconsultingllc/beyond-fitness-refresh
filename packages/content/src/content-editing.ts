import { sectionLabels, type ContentSection, type PageContent } from "./content";

export type EditorSelection = { sectionId: string; field?: string; item?: number; group?: number };
export const sameContent = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
export function protectedReason(section: ContentSection) {
  if (section.type === "header" || section.type === "homeHero")
    return "The page heading stays first so visitors and screen readers can identify this page.";
  if (section.type === "contact")
    return "The contact form must remain available; its delivery behavior is managed separately.";
  if (section.type === "commerce")
    return "Products, inventory and checkout are managed by Stripe; the store stays below its page heading.";
  return null;
}
export function reorder<T>(items: T[], index: number, direction: -1 | 1): T[] {
  const destination = index + direction;
  const current = items[index];
  const other = items[destination];
  if (current === undefined || other === undefined) return items;
  const next = [...items];
  next[index] = other;
  next[destination] = current;
  return next;
}
export function movePageSection(page: PageContent, id: string, direction: -1 | 1) {
  const index = page.sections.findIndex((s) => s.id === id);
  if (
    page.sections[index]?.type === "commerce" ||
    page.sections[index + direction]?.type === "commerce"
  )
    return page;
  if (index <= 0 || index + direction <= 0) return page;
  return { ...page, sections: reorder(page.sections, index, direction) };
}
export function duplicateSection(section: ContentSection, id: string): ContentSection {
  return { ...structuredClone(section), id };
}
export function changeSummary(live: PageContent | null | undefined, draft: PageContent): string[] {
  if (!live)
    return ["Publish this new page", ...draft.sections.map((s) => `Add ${sectionLabels[s.type]}`)];
  const changes: string[] = [];
  draft.sections.forEach((s, index) => {
    const old = live.sections.find((x) => x.id === s.id);
    if (!old) changes.push(`Add ${sectionLabels[s.type]}`);
    else {
      if (live.sections.findIndex((x) => x.id === s.id) !== index)
        changes.push(`Move ${sectionLabels[s.type]}`);
      if (!sameContent(old, s))
        changes.push(`Update text, images or layout in ${sectionLabels[s.type]}`);
    }
  });
  live.sections
    .filter((s) => !draft.sections.some((x) => x.id === s.id))
    .forEach((s) => changes.push(`Remove ${sectionLabels[s.type]}`));
  if (live.navigation !== draft.navigation)
    changes.push(draft.navigation ? "Add to navigation" : "Remove from navigation");
  if (!sameContent({ ...live, sections: [] }, { ...draft, sections: [] }))
    changes.push("Update page settings");
  return changes.length ? changes : ["No differences from the published page"];
}
export type EditSnapshot = { content: PageContent; selection: EditorSelection };
export type EditHistory = { past: EditSnapshot[]; present: EditSnapshot; future: EditSnapshot[] };
export function recordEdit(history: EditHistory, next: EditSnapshot): EditHistory {
  if (sameContent(history.present.content, next.content)) return { ...history, present: next };
  return { past: [...history.past.slice(-99), history.present], present: next, future: [] };
}
export function undoEdit(h: EditHistory): EditHistory {
  const previous = h.past.at(-1);
  return previous
    ? { past: h.past.slice(0, -1), present: previous, future: [h.present, ...h.future] }
    : h;
}
export function redoEdit(h: EditHistory): EditHistory {
  const next = h.future[0];
  return next ? { past: [...h.past, h.present], present: next, future: h.future.slice(1) } : h;
}

/** Three-way merge: keep independent edits; require a choice for overlapping edits. */
export function reviewConflict(base: PageContent, mine: PageContent, latest: PageContent) {
  const conflicts: string[] = [];
  const ids = [
    ...new Set([...mine.sections.map((s) => s.id), ...latest.sections.map((s) => s.id)]),
  ];
  const rows = ids.map((id) => {
    const before = base.sections.find((s) => s.id === id);
    const local = mine.sections.find((s) => s.id === id);
    const remote = latest.sections.find((s) => s.id === id);
    const localChanged = !sameContent(before, local);
    const remoteChanged = !sameContent(before, remote);
    if (localChanged && remoteChanged && !sameContent(local, remote)) conflicts.push(id);
    return { id, local, remote, chosen: localChanged ? local : remote };
  });
  const settings = (p: PageContent) => ({ ...p, sections: [] });
  const localSettings = !sameContent(settings(base), settings(mine));
  if (
    localSettings &&
    !sameContent(settings(base), settings(latest)) &&
    !sameContent(settings(mine), settings(latest))
  )
    conflicts.push("settings");
  const order = (p: PageContent) => p.sections.map((s) => s.id);
  const localOrder = !sameContent(order(base), order(mine));
  if (
    localOrder &&
    !sameContent(order(base), order(latest)) &&
    !sameContent(order(mine), order(latest))
  )
    conflicts.push("order");
  return {
    conflicts,
    merge(choices: Record<string, "mine" | "latest">): PageContent {
      const source = choices["settings"] === "latest" ? latest : localSettings ? mine : latest;
      const ordering = choices["order"] === "latest" ? latest : localOrder ? mine : latest;
      const selected = rows
        .map((row) =>
          conflicts.includes(row.id)
            ? choices[row.id] === "mine"
              ? row.local
              : row.remote
            : row.chosen,
        )
        .filter((s): s is ContentSection => Boolean(s));
      const rank = new Map(ordering.sections.map((s, i) => [s.id, i]));
      selected.sort((a, b) => (rank.get(a.id) ?? 999) - (rank.get(b.id) ?? 999));
      return { ...source, sections: selected };
    },
  };
}
