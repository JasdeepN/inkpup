-- Migration: 013_deposits_non_refundable
-- Description: Deposits are non-refundable (owner's decision, 2026-12-24). Updates the
-- seeded Terms & Policies email to match the deposit request email and the Policies page.
-- REPLACE only changes the seeded lines, so any other edits made in the admin stay.

UPDATE email_templates
SET body = REPLACE(
  REPLACE(
    body,
    '• Non-refundable within 48 hours of appointment',
    '• Non-refundable'
  ),
  'CANCELLATIONS:
• 48+ hours notice: deposit transfers to new date
• Less than 48 hours: deposit forfeited
• No-shows: deposit forfeited',
  'CANCELLATIONS:
• Your deposit isn''t refunded if you cancel or don''t show up'
),
updated_at = CURRENT_TIMESTAMP
WHERE slug = 'terms_policies';

INSERT OR IGNORE INTO schema_migrations (version, name) VALUES (13, '013_deposits_non_refundable');
