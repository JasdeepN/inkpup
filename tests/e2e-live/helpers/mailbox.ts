import { required } from './env';

/** The dev test mailbox's KV namespace (workers/e2e-mailbox). */
const NAMESPACE_ID = 'ac15e59b27a14aafa3eb294dd20059a1';

export type Mail = { to: string; from: string; subject: string; text: string; receivedAt: string };

function api(path: string) {
  const account = required('CLOUDFLARE_ACCOUNT_ID');
  return fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/storage/kv/namespaces/${NAMESPACE_ID}${path}`, {
    headers: { Authorization: `Bearer ${required('CLOUDFLARE_API_TOKEN')}` },
  });
}

/**
 * Waits for an email in the dev test mailbox whose recipient and subject match, and returns it.
 * Mail goes through Resend and Cloudflare Email Routing, so this polls for up to two minutes.
 */
export async function waitForMail(match: { to: string; subjectIncludes: string }, timeoutMs = 120_000): Promise<Mail> {
  const deadline = Date.now() + timeoutMs;
  const to = match.to.toLowerCase();
  while (Date.now() < deadline) {
    const list = (await (await api('/keys?prefix=msg:&limit=100')).json()) as {
      success: boolean;
      errors: unknown;
      result: Array<{ name: string; metadata?: { to?: string; subject?: string } }>;
    };
    if (!list.success) throw new Error(`Could not read the test mailbox: ${JSON.stringify(list.errors)}`);
    const hit = list.result.find(
      (k) => (k.metadata?.to ?? '').toLowerCase() === to && (k.metadata?.subject ?? '').includes(match.subjectIncludes)
    );
    if (hit) {
      return (await (await api(`/values/${encodeURIComponent(hit.name)}`)).json()) as Mail;
    }
    await new Promise((r) => setTimeout(r, 5_000));
  }
  throw new Error(`No email to ${match.to} with "${match.subjectIncludes}" in the subject arrived within ${timeoutMs / 1000}s`);
}
