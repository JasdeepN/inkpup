-- Migration: 012_create_inquiry_photos
-- Description: Reference photos a client attaches to an inquiry. The files live in the
-- private INQUIRY_PHOTOS R2 bucket; only the signed-in admin can view them.

CREATE TABLE IF NOT EXISTS inquiry_photos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  inquiry_id INTEGER NOT NULL REFERENCES inquiries(id) ON DELETE CASCADE,
  r2_key TEXT NOT NULL UNIQUE,
  content_type TEXT NOT NULL,
  size INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_inquiry_photos_inquiry ON inquiry_photos(inquiry_id);

INSERT OR IGNORE INTO schema_migrations (version, name) VALUES (12, '012_create_inquiry_photos');
