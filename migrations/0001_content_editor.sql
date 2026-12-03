-- Cloudflare D1: private page drafts, immutable published versions, and the live pointer.
-- Apply to bpf-content-preview for preview testing. Do not apply to bpf-content-prod
-- without the owner's approval.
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
