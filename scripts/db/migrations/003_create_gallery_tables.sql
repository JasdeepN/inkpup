-- Migration: 003_create_gallery_tables
-- Description: Gallery image metadata
-- Rebuilt 2026-12-21 from the dev D1 schema (inkpup-db-dev); the original file was never committed.


CREATE TABLE IF NOT EXISTS gallery_images (
  id TEXT PRIMARY KEY,
  key TEXT NOT NULL,
  url TEXT NOT NULL,
  category TEXT NOT NULL,
  alt TEXT NOT NULL,
  caption TEXT,
  width INTEGER,
  height INTEGER,
  size_bytes INTEGER,
  uploaded_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_gallery_category ON gallery_images(category);
CREATE INDEX IF NOT EXISTS idx_gallery_uploaded_at ON gallery_images(uploaded_at DESC);
CREATE INDEX IF NOT EXISTS idx_gallery_category_uploaded_at ON gallery_images(category, uploaded_at DESC);

INSERT OR IGNORE INTO schema_migrations (version, name) VALUES (3, '003_create_gallery_tables');
