#!/usr/bin/env node
/**
 * Prints the newest messages in the dev test mailbox (inkpup-e2e@notify.inkpup.ca).
 *
 * Usage: CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... node workers/e2e-mailbox/read.mjs [count] [--subject text]
 * The token needs Workers KV Storage read access.
 */
const NAMESPACE_ID = 'ac15e59b27a14aafa3eb294dd20059a1';
const token = process.env.CLOUDFLARE_API_TOKEN;
const account = process.env.CLOUDFLARE_ACCOUNT_ID;
if (!token || !account) {
  console.error('Set CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID first.');
  process.exit(1);
}

const args = process.argv.slice(2);
const count = Number(args.find((a) => /^\d+$/.test(a)) ?? 5);
const subjectIndex = args.indexOf('--subject');
const subjectFilter = subjectIndex >= 0 ? args[subjectIndex + 1]?.toLowerCase() : undefined;

const base = `https://api.cloudflare.com/client/v4/accounts/${account}/storage/kv/namespaces/${NAMESPACE_ID}`;
const headers = { Authorization: `Bearer ${token}` };

const list = await fetch(`${base}/keys?prefix=msg:&limit=100`, { headers }).then((r) => r.json());
if (!list.success) {
  console.error('Could not list the mailbox:', JSON.stringify(list.errors));
  process.exit(1);
}

const keys = list.result
  .filter((k) => !subjectFilter || (k.metadata?.subject ?? '').toLowerCase().includes(subjectFilter))
  .slice(0, count);

if (keys.length === 0) {
  console.log('No messages.');
}
for (const { name } of keys) {
  const message = await fetch(`${base}/values/${encodeURIComponent(name)}`, { headers }).then((r) => r.json());
  console.log(`--- ${message.receivedAt}\nFrom: ${message.from}\nTo: ${message.to}\nSubject: ${message.subject}\n\n${message.text}\n`);
}
