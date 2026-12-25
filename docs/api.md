# Routes and server actions

## Main Worker

### `POST /api/contact`

The public inquiry form. `multipart/form-data`.

| Field | Required | Notes |
|---|---|---|
| `name`, `email` | yes | email must look like an address |
| `message` | | |
| `phone`, `placement`, `placement_size`, `concept`, `budget` | | `concept` is put before `message`; `placement_size` wins over `placement` |
| `design_id` | | makes it a `flash` inquiry; the name is looked up from the gallery |
| `booking_type` | | `custom` makes it a `custom` inquiry |
| `reference_photos` | | up to 3 files |

| Response | When |
|---|---|
| `400 {"error":"Name and email are required"}` / `{"error":"Invalid email address"}` | missing or bad fields |
| `303` to `/contact?error=photos_<reason>` (keeps `design` / `type`) | a photo was refused |
| `303` to `/contact?success=true` | stored (or logged), whether or not the email sent |
| `303` to `/contact?error=true` | anything unexpected |

### `GET /api/gallery?category=<category>`

Lists gallery images from R2. `category` defaults to `healed`; an unknown one
gives `400` with the list of valid categories. The answer is
`{ items, fallback, fallbackReason, usedBundledFallback, credentialStatus }`.
On an R2 error it still answers `200` with `fallback: true`, an empty list
(or bundled sample images where `ALLOW_BUNDLED_GALLERY_FALLBACK` is on) and
which R2 settings are present, true or false, never their values.

### `POST /api/webhooks/resend`

Resend's webhook, checked with Svix headers (`svix-id`, `svix-timestamp`,
`svix-signature`) against `RESEND_WEBHOOK_SECRET`.

| Response | When |
|---|---|
| `401 {"error":"Invalid signature"}` | bad or missing signature |
| `500 {"error":"Server misconfigured"}` | `RESEND_WEBHOOK_SECRET` not set |
| `200 {"ok":true,"processed":false}` | any event other than `email.received` |
| `200 {"ok":true,"matched":false,"reason":"no_matching_inquiry"}` | sender has no inquiry |
| `200 {"ok":true,"matched":true,"stored":true,"inquiryId":…,"emailId":…,"notified":true}` | reply stored |

For `email.received` the body is fetched from Resend's Receiving API (two
tries), so the Resend API key needs full access, not sending only. In local
development only (`NODE_ENV=development`), a signature containing
`dev_bypass_signature` skips the check; see
[local-webhook-testing.md](local-webhook-testing.md).

### `POST /api/admin/reciever`

Signed admin webhook (the path is spelt this way in the code). Off unless
`ADMIN_WEBHOOK_URL` and `ADMIN_WEBHOOK_SECRET` are set, when it answers
`200 {"ok":true,"message":"webhook disabled"}`. With them set it checks the
signature and timestamp headers (`lib/admin-webhooks.ts`), answers `401` or
`400` on a bad request, and otherwise refreshes `/admin`.

### `GET /api/admin/inquiry-photo/<id>`

One client reference photo, for a signed-in admin only. Anyone else gets
`404`, as does an unknown id. `503` if D1 or the photo bucket isn't bound.
Sent with `Cache-Control: private, no-store`.

### `POST /api/admin/logout`

Clears the admin cookie and redirects (`303`) to `/?status=logout` on the
same host.

### `GET /api/r2-signed-url`

A Pages Router route (`pages/api/r2-signed-url.ts`), kept only to answer
old callers. Disabled; always `404 {"error":"Signed URL endpoint disabled"}`.

## Realtime Worker (`workers/realtime`)

Served on the admin host under `/realtime/*`.

| Method and path | What |
|---|---|
| `GET /realtime/inquiry/<id>/ws` | WebSocket for one inquiry's live updates |
| `POST /realtime/notify/<id>` | Broadcast to that inquiry's open pages (called by the main Worker through the `REALTIME` binding) |
| `GET /realtime/health` | `{"ok":true,"connections":<n>,"timestamp":…}` |

Messages: `connected`, `email_received`, `email_sent`, `status_changed`,
`ping` / `pong`.

## Admin server actions

All in `lib/`. `loginAction` and `logoutAction` don't need a session: one
makes it, the other clears it. `uploadGalleryAction` checks the session cookie
itself. Every other action calls `assertAdminSession()` first, so none of them
can be called signed out.

| File | Actions |
|---|---|
| `admin-actions.ts` | `loginAction`, `logoutAction`, `uploadGalleryAction` |
| `admin-actions-inquiries.ts` | `getInquiriesAction`, `getInquiryAction`, `getUnreadCountAction`, `getTemplatesForReplyAction`, `updateInquiryStatusAction`, `updateInquiryNotesAction`, `updateInquiryAppointmentAction`, `getInquiryPhotosAction`, `deleteInquiryAction`, `sendReplyAction`, `sendTemplateReplyAction`, `createCustomerFromInquiryAction`, `getCustomerForInquiryAction`, `saveUnifiedNotesAction` |
| `admin-actions-customers.ts` | list, get (with deposits), search, create, update, notes, delete, get-or-create |
| `admin-actions-deposits.ts` | list (all, by customer, inquiry or status), totals, create, update, mark received, mark refunded, delete, quick create |
| `admin-actions-pricing.ts` | styles, sizes and colour profiles (create, update, delete), the hero image and hero carousel |
| `admin-actions-templates.ts` | email templates (list, get, create, update, delete) |

## Pages

Public: `/`, `/about`, `/portfolio`, `/gallery`, `/flash`, `/pricing`,
`/custom-design`, `/contact`, `/policies`. Admin host: `/admin` (sign-in and
gallery), `/dashboard` with `inquiries`, `customers`, `pricing`, `templates`,
`hero`, `diagnostics`.
