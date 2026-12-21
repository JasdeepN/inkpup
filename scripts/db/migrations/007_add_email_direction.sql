-- Migration: 007_add_email_direction
-- Description: Track inbound vs outbound email and the Resend message id
-- Rebuilt 2026-12-21 from the dev D1 schema (inkpup-db-dev); the original file was never committed.


ALTER TABLE inquiry_emails ADD COLUMN direction TEXT DEFAULT 'outbound';
ALTER TABLE inquiry_emails ADD COLUMN from_email TEXT;
ALTER TABLE inquiry_emails ADD COLUMN resend_email_id TEXT;

INSERT OR IGNORE INTO schema_migrations (version, name) VALUES (7, '007_add_email_direction');
