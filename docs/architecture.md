# Architecture

Next.js 15 (App Router) built with OpenNext into a Cloudflare Worker, plus two
small Workers of its own.

```
Visitor ──► inkpup.ca / dev.inkpup.ca ───┐
Admin   ──► admin.inkpup.ca / dev.admin.inkpup.ca ──► Worker inkpup / inkpup-dev
                                          │   ├── D1 (binding DB)
                                          │   ├── R2: gallery bucket (R2_BUCKET), served at https://r2.inkpup.ca
                                          │   ├── R2: private reference photos (INQUIRY_PHOTOS)
                                          │   ├── KV (CACHE)
                                          │   ├── Resend (sends mail; posts inbound replies back)
                                          │   └── service binding REALTIME ──► Worker inkpup-realtime(-dev)
                                          │                                       (Durable Object InquiryUpdatesDO)
Admin's browser ◄── WebSocket /realtime/inquiry/<id>/ws ──┘
```

`wrangler.toml` only declares the route `dev.admin.inkpup.ca/*` for dev and
`inkpup.ca/*` for production. `dev.inkpup.ca` (and the `dev.admin.inkpup.ca`
custom domain) are attached to `inkpup-dev` as custom domains in the
Cloudflare dashboard (Workers & Pages → `inkpup-dev` → Settings → Domains &
Routes), not in this repo. As of Dec 25, 2026, `inkpup.ca` points at a
separate maintenance Worker (`inkpup-maintenance`, also not in this repo)
until go-live.

## Hosts

`lib/admin-hosts.ts` decides whether a request is for the admin portal: the
host is compared with `ADMIN_PORTAL_HOSTS` (default `admin.inkpup.ca`,
`dev.admin.inkpup.ca`, `admin.devapp.lan`; outside production also
`localhost` and `127.0.0.1`, unless `DISABLE_ADMIN_LOCAL_FALLBACKS` is set).
On an admin host, `lib/middleware.ts` rewrites every page path except
`/admin`, `/dashboard`, `/gallery`, `/uploads`, `/api/*` and static files to
`/admin`, and a single gallery category segment (for example `/flash`) to
`/admin?category=flash`.

## Admin sign-in

One shared password, `ADMIN_PORTAL_PASSWORD`. A good sign-in
(`loginAction` in `lib/admin-actions.ts`) sets a signed, HttpOnly cookie
(`ink-admin-session` unless `ADMIN_SESSION_COOKIE_NAME` says otherwise,
Secure in production) signed with `ADMIN_SESSION_SECRET`, valid for
`ADMIN_SESSION_TTL_HOURS` (default 8). The dashboard's server actions call
`assertAdminSession()` (`lib/admin-session.ts`) first; `uploadGalleryAction`
checks the cookie itself instead. Changing the secret signs everyone out.

## An inquiry, step by step

1. A visitor sends the form on `/contact` (also used for flash designs, with
   `design_id`, and custom requests, with `booking_type=custom`). It posts to
   `POST /api/contact`.
2. Reference photos are checked first (up to 3, 8 MB each, JPEG, PNG, WebP or
   HEIC by their real bytes). A bad file sends the visitor back to the form
   with nothing saved.
3. The inquiry is saved in D1 (`inquiries`). The design's name is looked up
   from the shop's own gallery, never taken from the form. Photos go to the
   private `INQUIRY_PHOTOS` bucket with a row in `inquiry_photos`. A D1 failure
   is logged and the email still goes.
4. Resend emails the owner (`CONTACT_EMAIL`). The visitor is redirected to
   `/contact?success=true` even if the email fails, because the inquiry is
   already stored.
5. The owner reads it in `/dashboard/inquiries`, replies from there (Resend
   sends it, and it's stored as an outbound `inquiry_emails` row) and moves it
   along the status steps in [database.md](database.md).
6. When the client replies by email, Resend's inbound webhook posts to
   `POST /api/webhooks/resend`. The reply is attached to that sender's newest
   inquiry; a `replied` inquiry becomes `pending` (the UI shows this as the
   client having answered). The realtime Worker then tells any open admin page
   to reload the conversation.

Clients never pick their own time: times are offered in the replies, and the
owner records the appointment on the inquiry.

## Code map

| Folder | What |
|---|---|
| `app/` | Pages; public pages at the root, admin at `app/admin` and `app/dashboard`, routes under `app/api` |
| `lib/admin-actions*.ts` | Every admin server action |
| `lib/db/` | D1 queries |
| `lib/schemas/` | zod schemas and the status lists |
| `lib/r2-server.ts`, `lib/r2server/` | Gallery storage and upload jobs |
| `lib/inquiry-photos.ts` | Reference photo checks and storage |
| `workers/realtime/` | The realtime Worker |
| `workers/e2e-mailbox/` | A test-only mailbox for the live browser tests |
| `scripts/db/migrations/` | D1 migrations |
| `tests/` | Playwright tests; `tests/e2e-live` runs against the dev site |
