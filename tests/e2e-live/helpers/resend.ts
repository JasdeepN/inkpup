import type { APIRequestContext } from '@playwright/test';

/**
 * When a client's reply doesn't reach the admin inbox, says whether Resend received it and
 * which webhook addresses Resend sends inbound mail to, so the failure points at the cause.
 * Prints only addresses and statuses, never keys or signing secrets.
 */
export async function describeInboundPath(request: APIRequestContext, apiKey: string, subject: string): Promise<string> {
  const headers = { Authorization: `Bearer ${apiKey}` };
  const lines: string[] = [];
  try {
    const hooks = await request.get('https://api.resend.com/webhooks', { headers });
    if (hooks.ok()) {
      const body = (await hooks.json()) as { data?: Array<{ endpoint?: string; status?: string; events?: string[] }> };
      const list = (body.data ?? []).map((h) => `${h.endpoint} (${h.status ?? 'unknown'}; ${(h.events ?? []).join(', ')})`);
      lines.push(`Resend webhooks: ${list.length ? list.join(' | ') : 'none'}`);
    } else {
      lines.push(`Resend webhooks: could not list (${hooks.status()})`);
    }
  } catch (error) {
    lines.push(`Resend webhooks: ${String(error)}`);
  }
  try {
    const received = await request.get('https://api.resend.com/emails/receiving', { headers });
    if (received.ok()) {
      const body = (await received.json()) as { data?: Array<{ subject?: string; created_at?: string }> };
      const hit = (body.data ?? []).find((m) => (m.subject ?? '').includes(subject));
      lines.push(hit ? `Resend received the reply at ${hit.created_at}` : 'Resend has no received email with that subject');
    } else {
      lines.push(`Resend received emails: could not list (${received.status()})`);
    }
  } catch (error) {
    lines.push(`Resend received emails: ${String(error)}`);
  }
  return lines.join('\n');
}
