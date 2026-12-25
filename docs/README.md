# Developer docs

Start here to check or fix the site by hand. These pages describe the `dev`
branch as of Dec 25, 2026.

| Page | What's in it |
|---|---|
| [architecture.md](architecture.md) | The Workers, hosts, bindings and how an inquiry flows from the form to the admin inbox |
| [api.md](api.md) | Every HTTP route, the realtime Worker's routes, and the admin server actions |
| [database.md](database.md) | D1 tables, status values, migrations and handy read-only queries |
| [operations.md](operations.md) | Config names, checking things by hand, deploying and rolling back |

Older, narrower guides that still apply:

- [local-cloudflare-dev.md](local-cloudflare-dev.md): running locally, with or without Cloudflare bindings
- [local-webhook-testing.md](local-webhook-testing.md): faking a client's emailed reply locally
- [D1-MIGRATION.md](D1-MIGRATION.md): the gallery's move to D1
- [../scripts/db/README.md](../scripts/db/README.md): exporting and importing D1 data
- [../workers/realtime/README.md](../workers/realtime/README.md): the realtime Worker
- [../workers/e2e-mailbox/README.md](../workers/e2e-mailbox/README.md): the test mailbox for the live browser tests

Secret values are never written here. Each page names the setting and says
where it's set.
