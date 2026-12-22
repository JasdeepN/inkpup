# Test mailbox (dev only)

`inkpup-e2e@notify.inkpup.ca` receives mail through Cloudflare Email Routing and this
Worker stores each message in the `inkpup-e2e-mailbox-dev` KV namespace for 7 days.
Use it as the client's email address when testing booking requests, replies and
deposit emails on the dev site, so nothing reaches a real inbox.

- Deployed by the dev deploy workflow (`Deploy test mailbox (dev only)` step).
- Routing rule: Cloudflare dashboard, inkpup.ca, Email, Email Routing, rule for the test address.
- Read it: `node workers/e2e-mailbox/read.mjs 5` with `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` set.

A message whose subject contains `[e2e-reply]` gets an automatic reply back to its
sender, which tests the path for client replies into the admin inbox.

It accepts only the test address and has no public URL.
