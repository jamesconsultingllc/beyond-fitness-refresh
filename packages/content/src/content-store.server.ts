import { readBinding } from "@bpf/shared/env.server";
import { isLocalContentTestMode, localContentDatabase } from "./content-local.server";
import { seedForPage, seedForPath, seedPages } from "./content-seeds";
import {
  validatePageContent,
  type EditorPayload,
  type PageContent,
  type PageSummary,
  type PageVersion,
} from "./content";
import { protectedReason } from "./content-editing";

export type D1Result = { meta: { changes: number } };
export type D1Statement = {
  bind: (...values: unknown[]) => D1Statement;
  first: <T>() => Promise<T | null>;
  all: <T>() => Promise<{ results: T[] }>;
  run: () => Promise<D1Result>;
};
export type ContentDatabase = {
  prepare: (sql: string) => D1Statement;
  batch: (statements: D1Statement[]) => Promise<D1Result[]>;
};

export function contentDatabase() {
  return (
    readBinding<ContentDatabase>("CONTENT_DB") ??
    (import.meta.env.DEV && isLocalContentTestMode() ? localContentDatabase() : undefined)
  );
}

export class ContentConfigurationError extends Error {}
export class StaleEditError extends Error {}

type PageRow = {
  id: string;
  title: string;
  slug: string;
  existing: number;
  draft_json: string | null;
  draft_revision: number;
  live_version: number;
  navigation: number;
  updated_at: string | null;
};

function requireDatabase() {
  const db = contentDatabase();
  if (!db) {
    throw new ContentConfigurationError(
      "Content storage is not connected in this environment. Apply the included D1 migration and bind CONTENT_DB.",
    );
  }
  return db;
}

function summary(row: PageRow): PageSummary {
  const draft = row.draft_json ? (JSON.parse(row.draft_json) as PageContent) : null;
  return {
    id: row.id,
    title: draft?.title ?? row.title,
    slug: row.slug,
    existing: Boolean(row.existing),
    hasDraft: draft !== null,
    draftRevision: row.draft_revision,
    liveVersion: row.live_version,
    updatedAt: row.updated_at,
  };
}

async function pageRow(id: string) {
  return requireDatabase().prepare("SELECT * FROM pages WHERE id = ?").bind(id).first<PageRow>();
}

export async function listContentPages(user: string) {
  const db = requireDatabase();
  const { results } = await db
    .prepare("SELECT * FROM pages ORDER BY existing DESC, title COLLATE NOCASE")
    .all<PageRow>();
  return { user, pages: results.map(summary) };
}

export async function getEditorPage(id: string, user: string): Promise<EditorPayload | null> {
  const row = await pageRow(id);
  if (!row) return null;
  const db = requireDatabase();
  const live = row.live_version
    ? await db
        .prepare("SELECT content_json FROM page_versions WHERE page_id = ? AND version = ?")
        .bind(id, row.live_version)
        .first<{ content_json: string }>()
    : null;
  const draftContent = row.draft_json
    ? validatePageContent(JSON.parse(row.draft_json), Boolean(row.existing))
    : null;
  const liveContent = live
    ? validatePageContent(JSON.parse(live.content_json), Boolean(row.existing))
    : null;
  const content = draftContent ?? liveContent;
  if (!content) throw new Error("This page has no saved content.");
  const { results } = await db
    .prepare(
      "SELECT version, published_at, published_by FROM page_versions WHERE page_id = ? ORDER BY version DESC",
    )
    .bind(id)
    .all<{ version: number; published_at: string; published_by: string }>();
  const versions: PageVersion[] = results.map((version) => ({
    version: version.version,
    publishedAt: version.published_at,
    publishedBy: version.published_by,
    live: version.version === row.live_version,
  }));
  return { page: summary(row), content, draftContent, liveContent, versions, user };
}

export async function getVersionContent(id: string, version: number, existing: boolean) {
  if (!Number.isInteger(version) || version < 1) return null;
  const row = await requireDatabase()
    .prepare("SELECT content_json FROM page_versions WHERE page_id = ? AND version = ?")
    .bind(id, version)
    .first<{ content_json: string }>();
  return row ? validatePageContent(JSON.parse(row.content_json), existing) : null;
}

export async function createContentPage(input: unknown, user: string) {
  const content = validatePageContent(input, false);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  try {
    await requireDatabase()
      .prepare(
        "INSERT INTO pages (id, title, slug, existing, draft_json, draft_revision, live_version, navigation, created_at, updated_at) VALUES (?, ?, ?, 0, ?, 1, 0, 0, ?, ?)",
      )
      .bind(id, content.title, content.slug, JSON.stringify(content), now, now)
      .run();
  } catch (error) {
    if (/UNIQUE/i.test(String(error)))
      throw new StaleEditError("That public address is already in use. Choose another.");
    throw error;
  }
  return { id, user };
}

export async function saveContentDraft(id: string, input: unknown, expectedRevision: number) {
  const existingRow = await pageRow(id);
  if (!existingRow) return null;
  const content = validatePageContent(input, Boolean(existingRow.existing));
  const previous = await getEditorPage(id, "admin");
  for (const section of previous?.liveContent?.sections ?? []) {
    if (
      protectedReason(section) &&
      !content.sections.some((s) => s.id === section.id && s.type === section.type)
    ) {
      throw new Error(`Protected section cannot be removed: ${protectedReason(section)}`);
    }
  }
  if (content.sections.filter((s) => s.type === "contact").length > 1)
    throw new Error("The contact form cannot be duplicated.");
  if (content.slug !== existingRow.slug)
    throw new Error("A page's public address cannot change after it is created.");
  const now = new Date().toISOString();
  const result = await requireDatabase()
    .prepare(
      "UPDATE pages SET draft_json = ?, draft_revision = draft_revision + 1, updated_at = ? WHERE id = ? AND draft_revision = ?",
    )
    .bind(JSON.stringify(content), now, id, expectedRevision)
    .run();
  if (!result.meta.changes)
    throw new StaleEditError(
      "This draft changed in another tab or on another device. Reload it before saving again.",
    );
  return getEditorPage(id, "admin");
}

export async function restoreContentVersion(id: string, version: number, expectedRevision: number) {
  const row = await pageRow(id);
  if (!row) return null;
  const result = await requireDatabase()
    .prepare(
      "UPDATE pages SET draft_json = (SELECT content_json FROM page_versions WHERE page_id = ? AND version = ?), draft_revision = draft_revision + 1, updated_at = ? WHERE id = ? AND draft_revision = ? AND EXISTS (SELECT 1 FROM page_versions WHERE page_id = ? AND version = ?)",
    )
    .bind(id, version, new Date().toISOString(), id, expectedRevision, id, version)
    .run();
  if (!result.meta.changes)
    throw new StaleEditError(
      "This draft changed before the version could be restored. Reload and try again.",
    );
  return getEditorPage(id, "admin");
}

export async function publishContentDraft(id: string, expectedRevision: number, user: string) {
  const row = await pageRow(id);
  if (!row) return null;
  if (!row.draft_json) throw new StaleEditError("There are no saved draft changes to publish.");
  // Validate before the atomic batch. Publishing always snapshots the saved draft,
  // never unsaved browser state.
  validatePageContent(JSON.parse(row.draft_json), Boolean(row.existing));
  const db = requireDatabase();
  const nextVersion = row.live_version + 1;
  const now = new Date().toISOString();
  const results = await db.batch([
    db
      .prepare(
        "INSERT INTO page_versions (page_id, version, content_json, published_at, published_by) SELECT id, live_version + 1, draft_json, ?, ? FROM pages WHERE id = ? AND draft_revision = ? AND draft_json IS NOT NULL",
      )
      .bind(now, user, id, expectedRevision),
    db
      .prepare(
        "UPDATE pages SET live_version = live_version + 1, draft_revision = draft_revision + 1, title = json_extract(draft_json, '$.title'), navigation = json_extract(draft_json, '$.navigation'), draft_json = NULL, updated_at = ? WHERE id = ? AND draft_revision = ? AND EXISTS (SELECT 1 FROM page_versions WHERE page_id = ? AND version = ?)",
      )
      .bind(now, id, expectedRevision, id, nextVersion),
    db
      .prepare(
        "DELETE FROM page_versions WHERE page_id = ? AND version <= (SELECT live_version - 3 FROM pages WHERE id = ?) AND EXISTS (SELECT 1 FROM pages WHERE id = ? AND live_version = ?)",
      )
      .bind(id, id, id, nextVersion),
  ]);
  if (results[0]?.meta.changes !== 1 || results[1]?.meta.changes !== 1) {
    throw new StaleEditError(
      "This page changed before publishing finished. Reload and try again; the previous live version was not replaced.",
    );
  }
  return { version: nextVersion, slug: row.slug, publishedAt: now };
}

export async function getPublishedPage(
  slug: string,
): Promise<{ content: PageContent; version: number } | null> {
  const db = contentDatabase();
  if (db) {
    try {
      const row = await db
        .prepare(
          "SELECT v.content_json, v.version FROM pages p JOIN page_versions v ON v.page_id = p.id AND v.version = p.live_version WHERE p.slug = ?",
        )
        .bind(slug)
        .first<{ content_json: string; version: number }>();
      if (row)
        return {
          content: validatePageContent(JSON.parse(row.content_json), !slug.startsWith("/pages/")),
          version: row.version,
        };
    } catch (error) {
      // Existing static content remains available while a new deployment awaits its migration.
      console.error("published content read failed", error);
    }
  }
  const id = seedForPath(slug);
  const content = id ? seedForPage(id) : undefined;
  return content ? { content, version: 1 } : null;
}

export async function getPublishedNavigation() {
  const db = contentDatabase();
  if (db) {
    try {
      const { results } = await db
        .prepare(
          "SELECT title, slug FROM pages WHERE live_version > 0 AND navigation = 1 ORDER BY existing DESC, title COLLATE NOCASE",
        )
        .all<{ title: string; slug: string }>();
      const bySlug = new Map(results.map((row) => [row.slug, row]));
      const order = ["/", "/about", "/pricing", "/testimonials", "/gallery", "/contact"];
      const ordered = order
        .map((slug) => bySlug.get(slug))
        .filter((row): row is { title: string; slug: string } => Boolean(row));
      ordered.splice(5, 0, { title: "Shop", slug: "/shop" });
      const custom = results.filter((row) => row.slug.startsWith("/pages/"));
      return [...ordered, ...custom];
    } catch (error) {
      console.error("published navigation read failed", error);
    }
  }
  const order = ["/", "/about", "/pricing", "/testimonials", "/gallery", "/contact"];
  const items = order
    .map((slug) => Object.values(seedPages).find((page) => page.slug === slug))
    .filter((page): page is PageContent => Boolean(page))
    .map((page) => ({ title: page.title, slug: page.slug }));
  items.splice(5, 0, { title: "Shop", slug: "/shop" });
  return items;
}

export async function resolveAdminPath(path: string) {
  const db = requireDatabase();
  return db
    .prepare("SELECT id, slug FROM pages WHERE slug = ? AND live_version > 0")
    .bind(path)
    .first<{ id: string; slug: string }>();
}

export async function imageReferenced(key: string, draft: boolean) {
  const db = requireDatabase();
  const needle = `r2:${key}`;
  if (draft) {
    const row = await db
      .prepare(
        "SELECT 1 AS found FROM pages WHERE instr(draft_json, ?) > 0 UNION ALL SELECT 1 FROM page_versions WHERE instr(content_json, ?) > 0 LIMIT 1",
      )
      .bind(needle, needle)
      .first<{ found: number }>();
    return Boolean(row);
  }
  const row = await db
    .prepare(
      "SELECT 1 AS found FROM pages p JOIN page_versions v ON v.page_id = p.id AND v.version = p.live_version WHERE instr(v.content_json, ?) > 0 LIMIT 1",
    )
    .bind(needle)
    .first<{ found: number }>();
  return Boolean(row);
}
