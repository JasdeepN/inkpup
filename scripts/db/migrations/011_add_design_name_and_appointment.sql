-- Migration: 011_add_design_name_and_appointment
-- Description: Keep the booked flash design's name on the inquiry, and the
-- appointment time agreed with the client after discussion (clients never pick times themselves).

ALTER TABLE inquiries ADD COLUMN design_name TEXT;
ALTER TABLE inquiries ADD COLUMN appointment_at TEXT;

INSERT OR IGNORE INTO schema_migrations (version, name) VALUES (11, '011_add_design_name_and_appointment');
