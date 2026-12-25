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

Production's database was set up before Wrangler tracked its migrations, so
it has no `d1_migrations` table (Wrangler's own list; the `schema_migrations`
table the migrations fill in themselves is separate, and Wrangler ignores it), and `002` is plain
`INSERT`s that fail on a second run. The deploy's migration step would try to
apply everything from `001` and stop at `002`. Before the first deploy from
`master`:

1. See what production already has (read only):

   ```bash
   npx wrangler d1 execute inkpup-db --env production --remote --command \
     "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"
   npx wrangler d1 migrations list inkpup-db --env production --remote
   ```

   The second command lists every migration as unapplied until
   `d1_migrations` exists.
2. Each migration also records itself in `schema_migrations`, so
   `SELECT version, name FROM schema_migrations ORDER BY version` (same
   command, read only) shows which ones production ran. Check the tables
   agree with that list.
3. Back up first (`scripts/db/export-data.sh`, or note a time-travel
   bookmark), then record those migrations as applied, by their file names,
   in Wrangler's table:

   ```sql
   CREATE TABLE IF NOT EXISTS d1_migrations (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     name TEXT UNIQUE,
     applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
   );
   INSERT INTO d1_migrations (name) VALUES
     ('001_create_pricing_tables.sql'),
     ('002_seed_pricing_data.sql');
     -- …one line per migration production already has
   ```

   Run it with `npx wrangler d1 execute inkpup-db --env production --remote --file <that file>`.
4. Run step 1's `migrations list` again: only the migrations production is
   missing should be left. The deploy then applies just those.
