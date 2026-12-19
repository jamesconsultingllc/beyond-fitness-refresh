import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  defaultPageTheme,
  themeContrastErrors,
  validatePageContent,
  type PageContent,
} from "@bpf/content/content";
import {
  getEditorPage,
  getPublishedPage,
  publishContentDraft,
  resolveAdminPath,
  restoreContentVersion,
  saveContentDraft,
  StaleEditError,
  type ContentDatabase,
  type D1Statement,
} from "@bpf/content/content-store.server";
import { handleAdminContent } from "../../apps/admin/src/lib/admin-content.server";
import { siteOrigins } from "@bpf/shared/site";
import { seedPages } from "@bpf/content/content-seeds";
import { handleAdminContentImage } from "../../apps/admin/src/lib/content-images.server";

const page = (heading: string): PageContent => ({
  title: "About us",
  slug: "/about",
  description: "About Beyond Physical Fitness",
  navigation: true,
  theme: { ...defaultPageTheme, accent: "#e4a885" },
  sections: [
    { id: "header", type: "header", eyebrow: "Est. 2004", title: heading, intro: "" },
    {
      id: "photo",
      type: "photoText",
      heading: "Mission",
      body: heading,
      image: {
        src: "r2:123e4567-e89b-42d3-a456-426614174000.jpg",
        alt: "Trainer",
        fit: "cover",
        focalX: 20,
        focalY: 30,
      },
      buttonLabel: "",
      buttonHref: "",
    },
  ],
});
type Row = {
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
type Version = { content_json: string; published_at: string; published_by: string };

class FakeStatement implements D1Statement {
  values: unknown[] = [];
  constructor(
    private db: FakeDb,
    readonly sql: string,
  ) {}
  bind(...values: unknown[]) {
    this.values = values;
    return this;
  }
  async first<T>(): Promise<T | null> {
    if (this.sql.startsWith("SELECT p.id, p.slug FROM pages p JOIN page_versions")) {
      const row = [...this.db.pages.values()].find((page) => page.slug === this.values[0]);
      const live = row && this.db.versions.has(`${row.id}:${row.live_version}`);
      return (live ? { id: row.id, slug: row.slug } : null) as T | null;
    }
    if (this.sql === "SELECT * FROM pages WHERE id = ?")
      return (this.db.pages.get(String(this.values[0])) ?? null) as T | null;
    if (this.sql.includes("SELECT content_json FROM page_versions")) {
      const version = this.db.versions.get(`${this.values[0]}:${this.values[1]}`);
      return (version ? { content_json: version.content_json } : null) as T | null;
    }
    if (this.sql.includes("JOIN page_versions") && this.sql.includes("p.slug")) {
      const row = [...this.db.pages.values()].find((page) => page.slug === this.values[0]);
      const version = row && this.db.versions.get(`${row.id}:${row.live_version}`);
      return (
        row && version && row.live_version
          ? { content_json: version.content_json, version: row.live_version }
          : null
      ) as T | null;
    }
    throw new Error(`Unhandled first SQL: ${this.sql}`);
  }
  async all<T>() {
    if (this.sql.includes("SELECT version, published_at")) {
      const id = String(this.values[0]);
      const results = [...this.db.versions.entries()]
        .filter(([key]) => key.startsWith(`${id}:`))
        .map(([key, value]) => ({
          version: Number(key.split(":")[1]),
          published_at: value.published_at,
          published_by: value.published_by,
        }))
        .sort((a, b) => b.version - a.version);
      return { results: results as T[] };
    }
    throw new Error(`Unhandled all SQL: ${this.sql}`);
  }
  async run() {
    return this.db.execute(this);
  }
}

class FakeDb implements ContentDatabase {
  pages = new Map<string, Row>();
  versions = new Map<string, Version>();
  constructor() {
    const content = page("Version 1");
    this.pages.set("about", {
      id: "about",
      title: content.title,
      slug: "/about",
      existing: 1,
      draft_json: null,
      draft_revision: 0,
      live_version: 1,
      navigation: 1,
      updated_at: null,
    });
    this.versions.set("about:1", {
      content_json: JSON.stringify(content),
      published_at: new Date().toISOString(),
      published_by: "owner@example.com",
    });
  }
  prepare(sql: string) {
    return new FakeStatement(this, sql);
  }
  async batch(statements: D1Statement[]) {
    const pages = structuredClone(this.pages);
    const versions = structuredClone(this.versions);
    try {
      const results = [];
      for (const statement of statements) results.push(await statement.run());
      return results;
    } catch (error) {
      this.pages = pages;
      this.versions = versions;
      throw error;
    }
  }
  async execute(statement: FakeStatement) {
    const { sql, values } = statement;
    if (sql.startsWith("UPDATE pages SET draft_json = ?")) {
      const row = this.pages.get(String(values[2]));
      if (!row || row.draft_revision !== values[3]) return { meta: { changes: 0 } };
      row.draft_json = String(values[0]);
      row.updated_at = String(values[1]);
      row.draft_revision += 1;
      return { meta: { changes: 1 } };
    }
    if (sql.startsWith("UPDATE pages SET draft_json = (SELECT")) {
      const row = this.pages.get(String(values[3]));
      const version = this.versions.get(`${values[0]}:${values[1]}`);
      if (!row || !version || row.draft_revision !== values[4]) return { meta: { changes: 0 } };
      row.draft_json = version.content_json;
      row.updated_at = String(values[2]);
      row.draft_revision += 1;
      return { meta: { changes: 1 } };
    }
    throw new Error(`Unhandled run SQL: ${sql}`);
  }
  async publish(statement: FakeStatement) {
    const { sql, values } = statement;
    if (sql.startsWith("INSERT INTO page_versions")) {
      const row = this.pages.get(String(values[2]));
      if (!row || !row.draft_json || row.draft_revision !== values[3])
        return { meta: { changes: 0 } };
      const next = row.live_version + 1;
      if (this.versions.has(`${row.id}:${next}`)) throw new Error("UNIQUE constraint failed");
      this.versions.set(`${row.id}:${next}`, {
        content_json: row.draft_json,
        published_at: String(values[0]),
        published_by: String(values[1]),
      });
      return { meta: { changes: 1 } };
    }
    if (sql.startsWith("UPDATE pages SET live_version")) {
      const row = this.pages.get(String(values[1]));
      const next = Number(values[4]);
      if (!row || row.draft_revision !== values[2] || !this.versions.has(`${row.id}:${next}`))
        return { meta: { changes: 0 } };
      const draft = JSON.parse(row.draft_json!) as PageContent;
      row.live_version += 1;
      row.draft_revision += 1;
      row.title = draft.title;
      row.navigation = draft.navigation ? 1 : 0;
      row.draft_json = null;
      row.updated_at = String(values[0]);
      return { meta: { changes: 1 } };
    }
    if (sql.startsWith("DELETE FROM page_versions")) {
      const id = String(values[0]);
      const row = this.pages.get(id)!;
      if (row.live_version !== values[3]) return { meta: { changes: 0 } };
      let changes = 0;
      for (const key of [...this.versions.keys()])
        if (key.startsWith(`${id}:`) && Number(key.split(":")[1]) <= row.live_version - 3) {
          this.versions.delete(key);
          changes += 1;
        }
      return { meta: { changes } };
    }
    throw new Error(`Unhandled batch SQL: ${sql}`);
  }
}

let db: FakeDb;
const originalPrepare = FakeStatement.prototype.run;
beforeEach(() => {
  db = new FakeDb();
  globalThis.__env__ = { CONTENT_DB: db };
  // Batch statements use the same conditional SQL as D1, applied atomically by the fake.
  FakeStatement.prototype.run = function () {
    if (
      this.sql.startsWith("INSERT INTO page_versions") ||
      this.sql.startsWith("UPDATE pages SET live_version") ||
      this.sql.startsWith("DELETE FROM page_versions")
    )
      return db.publish(this);
    return originalPrepare.call(this);
  };
  vi.spyOn(console, "error").mockImplementation(() => {});
});

it("checks the published version at the paired public origin without admin credentials", async () => {
  const fetchPage = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(new Response(null, { headers: { "x-content-version": "1" } }));
  try {
    const response = await handleAdminContent(
      new Request(`${siteOrigins.admin}/api/admin/content`, {
        method: "POST",
        body: JSON.stringify({ action: "verify", id: "about", version: 1 }),
      }),
      { auth: async () => ({ email: "editor@example.com" }) },
    );
    expect(await response.json()).toEqual({ confirmed: true, publicUrl: "/about" });
    const [target, options] = fetchPage.mock.calls[0]!;
    expect(String(target)).toMatch(`${siteOrigins.public}/about?content-check=about-1-`);
    expect(options?.redirect).toBe("manual");
    expect(new Headers(options?.headers).has("cookie")).toBe(false);
  } finally {
    fetchPage.mockRestore();
  }
});

describe("content validation and theme accessibility", () => {
  it("loads the existing homepage at / but keeps that address reserved for new pages", () => {
    expect(validatePageContent(seedPages["home"], true).slug).toBe("/");
    expect(() => validatePageContent(seedPages["home"])).toThrow(/must begin/);
  });
  it("rejects unreadable owner-selected color pairs with concrete ratios", () => {
    const errors = themeContrastErrors({
      ...defaultPageTheme,
      foreground: "#202020",
      background: "#101010",
    });
    expect(errors[0]).toMatch(/Page text needs 4.5:1 contrast/);
    expect(() =>
      validatePageContent(
        {
          ...page("Bad contrast"),
          theme: { ...defaultPageTheme, foreground: "#202020", background: "#101010" },
        },
        true,
      ),
    ).toThrow(/4.5:1/);
  });
  it("allows a new Summer Bootcamp address and rejects existing routes", () => {
    const summer = {
      ...page("Summer Bootcamp"),
      slug: "/pages/summer-bootcamp",
      sections: [
        {
          id: "header",
          type: "header",
          eyebrow: "Beyond Physical Fitness",
          title: "Summer Bootcamp",
          intro: "",
        },
      ],
    } satisfies PageContent;
    expect(validatePageContent(summer).slug).toBe("/pages/summer-bootcamp");
    expect(() => validatePageContent({ ...page("Collision"), slug: "/about" })).toThrow(
      /must begin/,
    );
  });
});

describe("draft and publish workflow", () => {
  it("does not offer an edit link for a seeded address without a published row", async () => {
    expect(await resolveAdminPath("/about")).toEqual({ id: "about", slug: "/about" });
    expect(await resolveAdminPath("/")).toBeNull();
  });

  it("does not offer an edit link when the live version row is missing", async () => {
    db.versions.delete("about:1");
    expect(await resolveAdminPath("/about")).toBeNull();
  });

  it("retains v2-v4, restores v2 with text/crop/theme, and publishes it as v5 retaining v3-v5", async () => {
    for (let version = 2; version <= 4; version += 1) {
      const current = (await getEditorPage("about", "owner@example.com"))!;
      const content = page(`Version ${version}`);
      content.theme = { ...defaultPageTheme, accent: version === 2 ? "#ffffff" : "#e4a885" };
      const saved = (await saveContentDraft("about", content, current.page.draftRevision))!;
      await publishContentDraft("about", saved.page.draftRevision, "owner@example.com");
    }
    let editor = (await getEditorPage("about", "owner@example.com"))!;
    expect(editor.page.liveVersion).toBe(4);
    expect(editor.versions.map((version) => version.version)).toEqual([4, 3, 2]);

    editor = (await restoreContentVersion("about", 2, editor.page.draftRevision))!;
    expect(editor.content.sections[0]).toMatchObject({ title: "Version 2" });
    expect(editor.content.sections[1]).toMatchObject({ image: { focalX: 20, focalY: 30 } });
    expect(editor.content.theme?.accent).toBe("#ffffff");
    expect((await getPublishedPage("/about"))?.content.sections[0]).toMatchObject({
      title: "Version 4",
    });

    const result = await publishContentDraft(
      "about",
      editor.page.draftRevision,
      "owner@example.com",
    );
    expect(result?.version).toBe(5);
    editor = (await getEditorPage("about", "owner@example.com"))!;
    expect(editor.versions.map((version) => version.version)).toEqual([5, 4, 3]);
    expect((await getPublishedPage("/about"))?.content.sections[0]).toMatchObject({
      title: "Version 2",
    });
  });

  it("rejects a stale draft without overwriting newer work", async () => {
    const first = await saveContentDraft("about", page("First tab"), 0);
    await expect(saveContentDraft("about", page("Older second tab"), 0)).rejects.toBeInstanceOf(
      StaleEditError,
    );
    expect(first?.page.draftRevision).toBe(1);
    expect((await getEditorPage("about", "owner@example.com"))?.content.sections[0]).toMatchObject({
      title: "First tab",
    });
  });

  it("a failed publish leaves the previous version live", async () => {
    await expect(publishContentDraft("about", 0, "owner@example.com")).rejects.toThrow(
      /no saved draft/,
    );
    expect((await getPublishedPage("/about"))?.version).toBe(1);
  });
});

describe("private content endpoints", () => {
  const denied = async () =>
    new Response(JSON.stringify({ error: "Sign in required" }), { status: 401 });
  it("rejects a direct editor API request before reading content", async () => {
    const response = await handleAdminContent(
      new Request("https://example.com/api/admin/content?id=about"),
      { auth: denied },
    );
    expect(response.status).toBe(401);
  });
  it("rejects a direct draft-image request before reading storage", async () => {
    const response = await handleAdminContentImage(
      new Request(
        "https://example.com/api/admin/content/image?key=123e4567-e89b-42d3-a456-426614174000.jpg",
      ),
      { auth: denied },
    );
    expect(response.status).toBe(401);
  });
});
