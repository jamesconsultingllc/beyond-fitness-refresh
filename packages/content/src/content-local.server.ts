/**
 * Dev-only content storage.
 *
 * The sandbox preview runs `vite dev`, which has no Cloudflare D1 database or R2 bucket
 * bound, so the content editor could not be tried there at all. This module supplies a
 * local SQLite database and a local photo folder for exactly that case.
 *
 * It is reachable only while `import.meta.env.DEV` is true. Vite replaces that with `false`
 * at build time, and the test runner is excluded explicitly, so a built deployment and the
 * test suite never use it.
 */
import { readBinding } from "@bpf/shared/env.server";
import { seedPages } from "./content-seeds";
import type { ContentDatabase, D1Result, D1Statement } from "./content-store.server";

/** True only in the running dev server — never in a build, never under the test runner. */
export function isLocalContentTestMode(): boolean {
  if (import.meta.env.DEV !== true) return false;
  const underTests = typeof process !== "undefined" && Boolean(process.env?.["VITEST"]);
  return !underTests;
}

const DB_FILE = "/tmp/bpf-content-local.sqlite";
const IMAGE_DIR = "/tmp/bpf-content-local-images";
const KEY_PATTERN = /^[a-f0-9-]{36}\.(jpg|png|webp)$/;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS pages (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  existing INTEGER NOT NULL DEFAULT 0 CHECK (existing IN (0, 1)),
  draft_json TEXT,
  draft_revision INTEGER NOT NULL DEFAULT 0,
  live_version INTEGER NOT NULL DEFAULT 0,
  navigation INTEGER NOT NULL DEFAULT 0 CHECK (navigation IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT
);
CREATE TABLE IF NOT EXISTS page_versions (
  page_id TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  version INTEGER NOT NULL CHECK (version > 0),
  content_json TEXT NOT NULL,
  published_at TEXT NOT NULL,
  published_by TEXT NOT NULL,
  PRIMARY KEY (page_id, version)
);
CREATE INDEX IF NOT EXISTS page_versions_page_desc ON page_versions(page_id, version DESC);
CREATE TABLE IF NOT EXISTS content_media (key TEXT PRIMARY KEY, uploaded_at TEXT NOT NULL, uploaded_by TEXT NOT NULL);
`;

type SqliteStatement = {
  get: (...values: unknown[]) => unknown;
  all: (...values: unknown[]) => unknown[];
  run: (...values: unknown[]) => { changes: number | bigint };
};
type SqliteDatabase = {
  prepare: (sql: string) => SqliteStatement;
  exec: (sql: string) => unknown;
};

/** Node's built-in SQLite, falling back to Bun's when the dev server runs under Bun. */
async function openSqlite(file: string): Promise<SqliteDatabase> {
  const nodeSqlite = "node:sqlite";
  try {
    const mod = (await import(/* @vite-ignore */ nodeSqlite)) as {
      DatabaseSync: new (path: string) => SqliteDatabase;
    };
    return new mod.DatabaseSync(file);
  } catch {
    const bunSqlite = "bun:sqlite";
    const mod = (await import(/* @vite-ignore */ bunSqlite)) as {
      Database: new (path: string) => SqliteDatabase;
    };
    return new mod.Database(file);
  }
}

async function openFileSystem() {
  const fsModule = "node:fs/promises";
  return (await import(/* @vite-ignore */ fsModule)) as {
    mkdir: (path: string, options: { recursive: true }) => Promise<unknown>;
    readFile: (path: string, encoding?: string) => Promise<Uint8Array | string>;
    writeFile: (path: string, data: Uint8Array | string) => Promise<unknown>;
  };
}

function seedLocalPages(db: SqliteDatabase) {
  const now = new Date().toISOString();
  const insertPage = db.prepare(
    "INSERT OR IGNORE INTO pages (id, title, slug, existing, draft_json, draft_revision, live_version, navigation, created_at, updated_at) VALUES (?, ?, ?, 1, NULL, 0, 1, ?, ?, ?)",
  );
  const insertVersion = db.prepare(
    "INSERT OR IGNORE INTO page_versions (page_id, version, content_json, published_at, published_by) VALUES (?, 1, ?, ?, 'local-test')",
  );
  for (const [id, content] of Object.entries(seedPages)) {
    insertPage.run(id, content.title, content.slug, content.navigation ? 1 : 0, now, now);
    insertVersion.run(id, JSON.stringify(content), now);
  }
}

let databasePromise: Promise<SqliteDatabase> | null = null;

function localDatabase(): Promise<SqliteDatabase> {
  if (!databasePromise) {
    databasePromise = (async () => {
      const db = await openSqlite(DB_FILE);
      db.exec(SCHEMA);
      seedLocalPages(db);
      return db;
    })().catch((error) => {
      databasePromise = null;
      throw error;
    });
  }
  return databasePromise;
}

class LocalStatement implements D1Statement {
  constructor(
    private readonly open: () => Promise<SqliteDatabase>,
    readonly sql: string,
    readonly values: unknown[] = [],
  ) {}

  bind(...values: unknown[]): D1Statement {
    return new LocalStatement(this.open, this.sql, values);
  }

  async first<T>(): Promise<T | null> {
    const db = await this.open();
    return (db.prepare(this.sql).get(...this.values) as T | undefined) ?? null;
  }

  async all<T>(): Promise<{ results: T[] }> {
    const db = await this.open();
    return { results: db.prepare(this.sql).all(...this.values) as T[] };
  }

  async run(): Promise<D1Result> {
    const db = await this.open();
    return { meta: { changes: Number(db.prepare(this.sql).run(...this.values).changes) } };
  }
}

class LocalDatabase implements ContentDatabase {
  prepare(sql: string): D1Statement {
    return new LocalStatement(localDatabase, sql);
  }

  async batch(statements: D1Statement[]): Promise<D1Result[]> {
    const db = await localDatabase();
    const local = statements as LocalStatement[];
    db.exec("BEGIN");
    try {
      const results: D1Result[] = [];
      for (const statement of local) results.push(await statement.run());
      db.exec("COMMIT");
      return results;
    } catch (error) {
      try {
        db.exec("ROLLBACK");
      } catch {
        // The transaction was already gone; the original error is the one that matters.
      }
      throw error;
    }
  }
}

const localDatabaseInstance = new LocalDatabase();

/** A SQLite-backed stand-in for the D1 binding, used only by the dev server. */
export function localContentDatabase(): ContentDatabase {
  return localDatabaseInstance;
}

type StoredImage = {
  arrayBuffer: () => Promise<ArrayBuffer>;
  httpMetadata: { contentType: string };
};

function imagePath(key: string) {
  if (!KEY_PATTERN.test(key)) throw new Error("Invalid photo key");
  return `${IMAGE_DIR}/${key}`;
}

/** A folder-backed stand-in for the R2 binding, used only by the dev server. */
export function localImageBucket() {
  return {
    async put(key: string, value: Uint8Array, options: { httpMetadata: { contentType: string } }) {
      const fs = await openFileSystem();
      const path = imagePath(key);
      await fs.mkdir(IMAGE_DIR, { recursive: true });
      await fs.writeFile(path, value);
      await fs.writeFile(
        `${path}.json`,
        JSON.stringify({ contentType: options.httpMetadata.contentType }),
      );
      return { key };
    },
    async get(key: string): Promise<StoredImage | null> {
      let path: string;
      try {
        path = imagePath(key);
      } catch {
        return null;
      }
      const fs = await openFileSystem();
      try {
        const bytes = (await fs.readFile(path)) as Uint8Array;
        let contentType = "application/octet-stream";
        try {
          const meta = JSON.parse((await fs.readFile(`${path}.json`, "utf8")) as string) as {
            contentType?: string;
          };
          if (meta.contentType) contentType = meta.contentType;
        } catch {
          // A photo uploaded before metadata existed is still served.
        }
        return {
          arrayBuffer: async () =>
            bytes.buffer.slice(
              bytes.byteOffset,
              bytes.byteOffset + bytes.byteLength,
            ) as ArrayBuffer,
          httpMetadata: { contentType },
        };
      } catch {
        return null;
      }
    },
  };
}

/** The real binding when one exists (every deployment), otherwise the dev stand-in. */
export function contentDatabaseBinding<T>(): T | undefined {
  return readBinding<T>("CONTENT_DB");
}
