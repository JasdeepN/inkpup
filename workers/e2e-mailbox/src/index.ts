import PostalMime from 'postal-mime';
import { EmailMessage } from 'cloudflare:email';

/** A message whose subject contains this gets an automatic reply, to test inbound replies end to end. */
const AUTO_REPLY_MARKER = '[e2e-reply]';

interface Env {
  MAIL: KVNamespace;
  MAILBOX_ADDRESS: string;
}

/** How long a test message is kept. */
const KEEP_SECONDS = 7 * 24 * 60 * 60;
const MAX_TEXT = 20_000;

export type StoredMessage = {
  to: string;
  from: string;
  subject: string;
  text: string;
  receivedAt: string;
  messageId?: string;
};

export default {
  async email(message: ForwardableEmailMessage, env: Env): Promise<void> {
    const to = message.to.toLowerCase();
    const [local, domain] = env.MAILBOX_ADDRESS.toLowerCase().split('@');
    // Accept the test address and its +tags (inkpup-e2e+anything@...), nothing else
    const accepted = to === `${local}@${domain}` || (to.startsWith(`${local}+`) && to.endsWith(`@${domain}`));
    if (!accepted) {
      message.setReject('Unknown address');
      return;
    }

    const parsed = await PostalMime.parse(message.raw);
    const text = (parsed.text || stripHtml(parsed.html || '')).slice(0, MAX_TEXT);
    const stored: StoredMessage = {
      to,
      from: message.from,
      subject: parsed.subject || '',
      text,
      receivedAt: new Date().toISOString(),
      messageId: parsed.messageId,
    };

    // Newest first when listed: keys sort by an inverted timestamp
    const key = `msg:${String(9_999_999_999_999 - Date.now()).padStart(13, '0')}:${crypto.randomUUID()}`;
    await env.MAIL.put(key, JSON.stringify(stored), {
      expirationTtl: KEEP_SECONDS,
      metadata: { to, subject: stored.subject.slice(0, 200), receivedAt: stored.receivedAt },
    });
    console.log(JSON.stringify({ event: 'stored', to, subjectLength: stored.subject.length }));

    if (stored.subject.toLowerCase().includes(AUTO_REPLY_MARKER) && parsed.messageId) {
      const raw = [
        `From: InkPup Test Client <${env.MAILBOX_ADDRESS}>`,
        `To: ${message.from}`,
        `Subject: Re: ${stored.subject.replace(/[\r\n]+/g, ' ')}`,
        `Message-ID: <${crypto.randomUUID()}@${domain}>`,
        `In-Reply-To: ${parsed.messageId}`,
        `References: ${parsed.messageId}`,
        `Date: ${new Date().toUTCString()}`,
        'MIME-Version: 1.0',
        'Content-Type: text/plain; charset=utf-8',
        '',
        'This is an automatic reply from the inkpup dev test mailbox.',
        'If you can read this sentence in the admin inbox, customer replies are coming through with their text.',
      ].join('\r\n');
      try {
        await message.reply(new EmailMessage(env.MAILBOX_ADDRESS, message.from, raw));
        console.log(JSON.stringify({ event: 'auto_replied' }));
      } catch (error) {
        console.log(JSON.stringify({ event: 'auto_reply_failed', error: String(error) }));
      }
    }
  },
};

function stripHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
