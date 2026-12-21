-- Migration: 006_seed_email_templates
-- Description: Default reply templates
-- Rebuilt 2026-12-21 from the dev D1 schema (inkpup-db-dev); the original file was never committed.

INSERT OR IGNORE INTO email_templates (slug, name, subject, body, is_default) VALUES
  ('deposit_request', 'Deposit Request', 'Deposit Request for Your Tattoo Appointment - InkPup',
  'Hi {{name}},

Thanks for reaching out about {{design}}!

To secure your appointment, I require a ${{amount}} deposit. This deposit goes toward your final tattoo price and is non-refundable.

Payment options:
• E-transfer to: inkpup@email.com
• PayPal: paypal.me/inkpup

Once I receive your deposit, I''ll confirm your appointment date.

Questions? Just reply to this email.

– InkPup',
  1);

INSERT OR IGNORE INTO email_templates (slug, name, subject, body, is_default) VALUES
  ('booking_confirmed', 'Booking Confirmed', 'Your Tattoo Appointment is Confirmed! - InkPup',
  'Hi {{name}},

Your appointment is confirmed for {{date}} at {{time}}.

Design: {{design}}
Location: Toronto, ON (exact address sent 24hrs before)

What to bring:
• Valid ID
• Snacks/drinks (sessions over 2 hours)
• Reference photos if applicable

Please arrive 10-15 minutes early.

See you soon!
– InkPup',
  1);

INSERT OR IGNORE INTO email_templates (slug, name, subject, body, is_default) VALUES
  ('aftercare', 'Aftercare Instructions', 'Tattoo Aftercare Instructions - InkPup',
  'Hi {{name}},

Congrats on your new tattoo! Here''s how to keep it looking fresh:

FIRST 24 HOURS:
• Leave bandage on for 2-4 hours
• Wash gently with unscented soap
• Pat dry, don''t rub

DAYS 1-14:
• Apply thin layer of unscented lotion 2-3x daily
• Don''t scratch or pick at scabs
• Avoid swimming, hot tubs, direct sunlight

HEALING TIME:
• Surface healing: 2-3 weeks
• Full healing: 4-6 weeks

Questions? Reply to this email or DM me on Instagram @inkpup.

– InkPup',
  1);

INSERT OR IGNORE INTO email_templates (slug, name, subject, body, is_default) VALUES
  ('terms_policies', 'Terms & Policies', 'Booking Terms & Policies - InkPup',
  'Hi {{name}},

Before we proceed, please review my booking terms:

DEPOSITS:
• Required to secure your appointment
• Applied to final tattoo price
• Non-refundable within 48 hours of appointment

CANCELLATIONS:
• 48+ hours notice: deposit transfers to new date
• Less than 48 hours: deposit forfeited
• No-shows: deposit forfeited

TOUCH-UPS:
• Free within 3 months of original session
• Must be booked in advance

AGE REQUIREMENT:
• Must be 18+ with valid ID

Reply "I agree" to confirm you''ve read these terms.

– InkPup',
  1);

INSERT OR IGNORE INTO schema_migrations (version, name) VALUES (6, '006_seed_email_templates');
