-- Additive only: preserves every page, draft, version and existing image reference.
CREATE TABLE IF NOT EXISTS content_media (
  key TEXT PRIMARY KEY,
  uploaded_at TEXT NOT NULL,
  uploaded_by TEXT NOT NULL
);