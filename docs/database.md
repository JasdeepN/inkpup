# Database (Cloudflare D1)

Binding `DB`. Databases: `inkpup-db` (production) and `inkpup-db-dev` (dev),
both in `wrangler.toml`. Migrations are in `scripts/db/migrations/`, applied
in order by the deploy workflow (`wrangler d1 migrations apply`).

## Tables

| Table | From migration | Holds |
|---|---|---|
| `styles`, `size_categories`, `color_profiles` | 001, 002 | The pricing calculator's choices and prices |
| `gallery_images` | 003 | Gallery entries (the files themselves are in R2) |
| `site_settings` | 004 | Settings such as the hero image and carousel |
| `inquiries` | 005, 010, 011 | Each inquiry: type, contact details, message, design, placement, budget, status, customer, appointment |
| `inquiry_emails` | 005, 007 | Every email on an inquiry, `direction` `inbound` or `outbound` |
| `email_templates` | 006 | Reply templates |
| `customers` | 008 | Client profiles |
| `deposits` | 009, 013 | Deposits per customer or inquiry; non-refundable from 013 |
| `inquiry_photos` | 012 | Reference photos: R2 key and content type per inquiry |

## Status values

Inquiries (`lib/schemas/inquiry.ts`): `unread`, `read`, `replied`,
`customer_created`, `deposit_received`, `design`, `booked`, `archived`.
The inbound email webhook also writes `pending` for a `replied` inquiry whose
client answered; it isn't in the schema list, and the admin page treats it as
read with a new reply.

Inquiry types: `contact`, `flash`, `custom`.

Deposits (`lib/schemas/customer.ts`): `pending`, `received`, `refunded`;
methods `e-transfer`, `cash`, `credit`, `other`.

## Handy read-only queries

Run from the repo root; drop `--remote` for your local database.

```bash
npx wrangler d1 execute inkpup-db-dev --env dev --remote --command \
  "SELECT id, inquiry_type, status, created_at FROM inquiries ORDER BY created_at DESC LIMIT 10"

npx wrangler d1 execute inkpup-db-dev --env dev --remote --command \
  "SELECT inquiry_id, direction, subject, created_at FROM inquiry_emails ORDER BY created_at DESC LIMIT 10"

npx wrangler d1 migrations list inkpup-db-dev --env dev --remote
```

For full exports and imports, use `scripts/db/` ([README](../scripts/db/README.md)).

## Before the first production deploy

Production's database was set up before migrations were tracked, so it has
no `d1_migrations` table, and `002` is plain `INSERT`s. Mark the migrations
it already has as applied before the first deploy from `master`, or the
deploy's migration step fails at `002`.
