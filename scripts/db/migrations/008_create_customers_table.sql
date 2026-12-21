-- Migration: 008_create_customers_table
-- Description: Customers
-- Rebuilt 2026-12-21 from the dev D1 schema (inkpup-db-dev); the original file was never committed.


CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  phone TEXT,
  notes TEXT,
  total_deposits REAL DEFAULT 0,
  inquiry_count INTEGER DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_customers_email ON customers(email);
CREATE INDEX IF NOT EXISTS idx_customers_name ON customers(name);
CREATE INDEX IF NOT EXISTS idx_customers_created ON customers(created_at DESC);

INSERT OR IGNORE INTO schema_migrations (version, name) VALUES (8, '008_create_customers_table');
