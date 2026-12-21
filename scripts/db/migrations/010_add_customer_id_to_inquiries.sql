-- Migration: 010_add_customer_id_to_inquiries
-- Description: Link inquiries to customers
-- Rebuilt 2026-12-21 from the dev D1 schema (inkpup-db-dev); the original file was never committed.


ALTER TABLE inquiries ADD COLUMN customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_inquiries_customer ON inquiries(customer_id);

INSERT OR IGNORE INTO schema_migrations (version, name) VALUES (10, '010_add_customer_id_to_inquiries');
