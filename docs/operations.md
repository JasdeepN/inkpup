# Operations: config, checking by hand, deploy and rollback

## Config

Bindings and plain settings are in `wrangler.toml` per environment
(`env.dev`, `env.production`). The values written as `${NAME}` there are
filled in from GitHub Actions secrets at deploy time. Locally, copy
`.env.example` to `.env` (never commit it).

| Name | What it's for |
|---|---|
| `DB` | D1 binding |
| `R2_BUCKET` | Gallery bucket binding (`dev-bucket` on dev) |
| `INQUIRY_PHOTOS` | Private reference photo bucket binding |
| `CACHE` | KV binding |
| `REALTIME` | Service binding to the realtime Worker |
| `ADMIN_PORTAL_PASSWORD` | The admin password |
| `ADMIN_SESSION_SECRET` | Signs the admin cookie |
| `ADMIN_SESSION_COOKIE_NAME`, `ADMIN_SESSION_TTL_HOURS` | Optional; default `ink-admin-session` and 8 hours |
| `ADMIN_PORTAL_HOSTS` | Hosts that get the admin portal |
| `CONTACT_EMAIL` | Where new inquiries are emailed |
| `RESEND_API_KEY` | Sending mail and reading inbound replies (needs full access) |
| `RESEND_WEBHOOK_SECRET` | Checks Resend's webhook |
| `R2_ACCOUNT_ID`, `R2_BUCKET` / `R2_BUCKET_NAME`, `R2_API_TOKEN` or `R2_ACCESS_KEY_ID` + `R2_SECRET_ACCESS_KEY` | R2's S3 API for gallery uploads |
| `R2_PUBLIC_HOSTNAME` | Public image host, `https://r2.inkpup.ca` |
| `CF_ACCOUNT_ID`, `CF_ZONE_ID`, `CLOUDFLARE_ANALYTICS_TOKEN` | Dashboard analytics and deploy |
| `ADMIN_WEBHOOK_URL`, `ADMIN_WEBHOOK_SECRET` | Optional signed admin webhook |
| `CF_WEB_ANALYTICS_TOKEN` | Optional analytics beacon |

GitHub Actions secrets used by deploy are listed in the top-level
[README](../README.md#required-github-secrets).

## Checking things by hand (dev)

| Check | How | Good result |
|---|---|---|
| Site is up | open https://dev.inkpup.ca | home page with gallery images |
| Gallery API | `curl -s 'https://dev.inkpup.ca/api/gallery?category=flash' \| jq '{fallback, n: (.items\|length)}'` | `fallback: false` and a count above 0 |
| Bad category refused | `curl -s -o /dev/null -w '%{http_code}\n' 'https://dev.inkpup.ca/api/gallery?category=nope'` | `400` |
| Admin is protected | open https://dev.admin.inkpup.ca/dashboard in a private window | sent to the sign-in page |
| Photo route is private | `curl -s -o /dev/null -w '%{http_code}\n' https://dev.admin.inkpup.ca/api/admin/inquiry-photo/1` | `404` when signed out |
| Resend webhook refuses fakes | `curl -s -X POST -d '{}' https://dev.admin.inkpup.ca/api/webhooks/resend` | `{"error":"Invalid signature"}` |
| Realtime Worker | `curl -s https://dev.admin.inkpup.ca/realtime/health` | `{"ok":true,…}` |
| Full inquiry | send the form on dev with a photo, then open it in `/dashboard/inquiries`; reply, then answer that email from the client's mailbox | the inquiry, its photo and both emails show; the client's reply appears without reloading |
| Database | the queries in [database.md](database.md) | the new rows are there |
| Worker logs | `npx wrangler tail inkpup-dev` while you repeat a step | no errors |
| Tests | `npm test` (Jest), `npm run test:e2e` (Playwright locally), `npm run test:e2e:live` (against the dev site) | pass |

Resend's own dashboard shows each email sent and each webhook delivery with
its response code.

## Deploy

`.github/workflows/deploy-cloudflare-workers.yml` runs on a push to `master`
or any branch whose name starts with `dev`:

1. builds once (`next build`, then OpenNext);
2. runs the unit tests; the local Playwright tests run only on `master`;
3. if the unit tests passed, applies D1 migrations, deploys the realtime
   Worker, then the main Worker (`master` → production `inkpup`, `dev*` →
   `inkpup-dev`);
4. on `dev*`, runs the live browser tests against the dev site.

The manual run's `skip_tests` option doesn't work today: it skips the unit
tests, and the deploy job only runs after they pass, so nothing deploys.

So pushing to a `dev…` branch deploys the dev site. Name a branch something
else (for example `fix/…` or `docs/…`) to push without deploying.

Before deploying production, see "Before the first production deploy" in
[database.md](database.md), and move `inkpup.ca` off the maintenance Worker,
since the production route `inkpup.ca/*` can't be taken while another Worker
holds it.

## Rollback

- **Code**: `npx wrangler deployments list --env dev` (or `--env production`),
  then `npx wrangler rollback <version id> --env dev`. Or in the dashboard:
  Workers & Pages → the Worker → Deployments → Rollback. Roll back the
  realtime Worker the same way from `workers/realtime` if it changed.
- **Database**: migrations only go forward. Note a bookmark before a risky
  one (`npx wrangler d1 time-travel info inkpup-db-dev --env dev`), and
  restore with `npx wrangler d1 time-travel restore … --bookmark <bookmark>`.
  A restore loses inquiries and emails received since then, so export them
  first (`scripts/db/export-data.sh`).
- **Taking the live site offline**: point `inkpup.ca` at `inkpup-maintenance`
  again (Workers & Pages → `inkpup-maintenance` → Settings → Domains & Routes).
