-- Migration: 009_create_deposits_table
-- Description: Deposits
-- Rebuilt 2026-12-21 from the dev D1 schema (inkpup-db-dev); the original file was never committed.


CREATE TABLE IF NOT EXISTS deposits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL,
  inquiry_id INTEGER,
  amount REAL NOT NULL,
  method TEXT DEFAULT 'e-transfer',
  status TEXT DEFAULT 'pending',
  reference TEXT,
  notes TEXT,
  received_at TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE,
  FOREIGN KEY (inquiry_id) REFERENCES inquiries(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_deposits_customer ON deposits(customer_id);
CREATE INDEX IF NOT EXISTS idx_deposits_inquiry ON deposits(inquiry_id);
CREATE INDEX IF NOT EXISTS idx_deposits_status ON deposits(status);
CREATE INDEX IF NOT EXISTS idx_deposits_created ON deposits(created_at DESC);

INSERT OR IGNORE INTO schema_migrations (version, name) VALUES (9, '009_create_deposits_table');
