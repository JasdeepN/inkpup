/**
 * @jest-environment node
 *
 * The inbound email webhook: a client's reply reaches the right inquiry in the admin inbox,
 * and forged or unsigned calls are refused.
 */
import { NextRequest } from 'next/server';
import { Webhook } from 'svix';

const receivingGet = jest.fn();
const createInboundEmail = jest.fn();
const notifyInquiryUpdate = jest.fn();
const getD1Binding = jest.fn();

jest.mock('resend', () => ({
  Resend: jest.fn().mockImplementation(() => ({ emails: { receiving: { get: receivingGet } } })),
}));
jest.mock('@/lib/db/d1', () => ({ getD1Binding: () => getD1Binding() }));
jest.mock('@/lib/db/inquiry-emails', () => ({
  createInboundEmail: (...args: unknown[]) => createInboundEmail(...args),
}));
jest.mock('@/lib/services/realtime', () => ({
  notifyInquiryUpdate: (...args: unknown[]) => notifyInquiryUpdate(...args),
}));

import { POST } from './route';

const SECRET = 'whsec_' + Buffer.from('inkpup-webhook-test-secret').toString('base64');

type Row = { id: number; status: string; email: string; created_at: string };

/** A small stand-in for D1 that answers the two queries the webhook makes. */
function fakeDb(rows: Row[]) {
  const updates: Array<{ sql: string; args: unknown[] }> = [];
  return {
    updates,
    prepare(sql: string) {
      return {
        bind(...args: unknown[]) {
          return {
            async first() {
              if (!/FROM inquiries/i.test(sql)) throw new Error(`unexpected query ${sql}`);
              let matches = rows.filter((r) => r.email.toLowerCase() === args[0]);
              if (/ORDER BY created_at DESC/i.test(sql)) {
                matches = [...matches].sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id);
              }
              const row = matches[0];
              return row ? { id: row.id, status: row.status } : null;
            },
            async run() {
              updates.push({ sql, args });
              return { success: true };
            },
          };
        },
      };
    },
  };
}

function received(overrides: Partial<{ from: string; subject: string; email_id: string }> = {}) {
  return {
    type: 'email.received',
    created_at: '2026-12-22T10:00:00.000Z',
    data: {
      email_id: 'em_123',
      created_at: '2026-12-22T10:00:00.000Z',
      from: 'Sam Client <Sam@Example.com>',
      to: ['contact@mail.inkpup.ca'],
      bcc: [],
      cc: [],
      message_id: '<abc@example.com>',
      subject: 'Re: Your tattoo inquiry',
      attachments: [],
      ...overrides,
    },
  };
}

function signedRequest(body: unknown, secret = SECRET) {
  const payload = JSON.stringify(body);
  const id = 'msg_' + Math.random().toString(36).slice(2);
  const now = new Date();
  const signature = new Webhook(secret).sign(id, now, payload);
  return new NextRequest('https://dev.inkpup.ca/api/webhooks/resend', {
    method: 'POST',
    body: payload,
    headers: {
      'svix-id': id,
      'svix-timestamp': String(Math.floor(now.getTime() / 1000)),
      'svix-signature': signature,
    },
  });
}

let db: ReturnType<typeof fakeDb>;

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
  process.env.RESEND_WEBHOOK_SECRET = SECRET;
  process.env.RESEND_API_KEY = 'test-key';
  db = fakeDb([{ id: 7, status: 'replied', email: 'sam@example.com', created_at: '2026-12-01 10:00:00' }]);
  getD1Binding.mockReturnValue(db);
  receivingGet.mockResolvedValue({ data: { text: 'Thursday works for me!', html: '' }, error: null });
  createInboundEmail.mockResolvedValue({ id: 99 });
  notifyInquiryUpdate.mockResolvedValue(undefined);
});

describe('POST /api/webhooks/resend', () => {
  it('stores a client reply on their inquiry and tells the open admin page', async () => {
    const res = await POST(signedRequest(received()));
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(receivingGet).toHaveBeenCalledWith('em_123');
    expect(createInboundEmail).toHaveBeenCalledWith(db, {
      inquiry_id: 7,
      subject: 'Re: Your tattoo inquiry',
      body: 'Thursday works for me!',
      from_email: 'sam@example.com',
      resend_email_id: 'em_123',
    });
    expect(notifyInquiryUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'email_received', inquiryId: 7, emailId: 99 })
    );
    expect(json).toMatchObject({ matched: true, stored: true, inquiryId: 7 });
  });

  it('moves a replied inquiry back to pending so it shows as needing an answer', async () => {
    await POST(signedRequest(received()));

    expect(db.updates).toHaveLength(1);
    expect(db.updates[0].sql).toMatch(/SET status = 'pending'/);
    expect(db.updates[0].args).toEqual([7]);
  });

  it('leaves the status alone when the inquiry was not waiting on the client', async () => {
    db = fakeDb([{ id: 7, status: 'deposit_received', email: 'sam@example.com', created_at: '2026-12-01' }]);
    getD1Binding.mockReturnValue(db);

    await POST(signedRequest(received()));

    expect(createInboundEmail).toHaveBeenCalled();
    expect(db.updates).toHaveLength(0);
  });

  it('attaches the reply to the client\'s newest inquiry when they have more than one', async () => {
    db = fakeDb([
      { id: 3, status: 'archived', email: 'sam@example.com', created_at: '2026-06-01 09:00:00' },
      { id: 12, status: 'replied', email: 'sam@example.com', created_at: '2026-12-20 09:00:00' },
    ]);
    getD1Binding.mockReturnValue(db);

    await POST(signedRequest(received()));

    expect(createInboundEmail).toHaveBeenCalledWith(db, expect.objectContaining({ inquiry_id: 12 }));
  });

  it('refuses a call with a bad signature and stores nothing', async () => {
    const forged = signedRequest(received(), 'whsec_' + Buffer.from('someone-else').toString('base64'));

    const res = await POST(forged);

    expect(res.status).toBe(401);
    expect(createInboundEmail).not.toHaveBeenCalled();
  });

  it('refuses everything when the webhook secret is not set', async () => {
    delete process.env.RESEND_WEBHOOK_SECRET;

    const res = await POST(signedRequest(received()));

    expect(res.status).toBe(500);
    expect(createInboundEmail).not.toHaveBeenCalled();
  });

  it('does not accept the dev test signature outside development', async () => {
    const req = new NextRequest('https://inkpup.ca/api/webhooks/resend', {
      method: 'POST',
      body: JSON.stringify(received()),
      headers: { 'svix-id': 'x', 'svix-timestamp': String(Math.floor(Date.now() / 1000)), 'svix-signature': 'v1,dev_bypass_signature' },
    });

    const res = await POST(req);

    expect(res.status).toBe(401);
    expect(createInboundEmail).not.toHaveBeenCalled();
  });

  it('ignores mail from someone with no inquiry', async () => {
    const res = await POST(signedRequest(received({ from: 'stranger@example.com' })));

    expect(await res.json()).toMatchObject({ matched: false });
    expect(createInboundEmail).not.toHaveBeenCalled();
  });

  it('uses the HTML part as plain text when a reply has no text part', async () => {
    receivingGet.mockResolvedValue({
      data: { text: '', html: '<div>Sounds good &amp; see you<br>Sam</div><style>p{}</style>' },
      error: null,
    });

    await POST(signedRequest(received()));

    expect(createInboundEmail).toHaveBeenCalledWith(db, expect.objectContaining({ body: 'Sounds good & see you\nSam' }));
  });

  it('tries once more when the reply text is not ready yet', async () => {
    jest.useFakeTimers();
    receivingGet
      .mockResolvedValueOnce({ data: null, error: { name: 'not_found', message: 'not ready' } })
      .mockResolvedValueOnce({ data: { text: 'Second try', html: '' }, error: null });

    const pending = POST(signedRequest(received()));
    await jest.advanceTimersByTimeAsync(1500);
    await pending;
    jest.useRealTimers();

    expect(receivingGet).toHaveBeenCalledTimes(2);
    expect(createInboundEmail).toHaveBeenCalledWith(db, expect.objectContaining({ body: 'Second try' }));
  });

  it('still records the reply, with a note, when its text cannot be loaded', async () => {
    jest.useFakeTimers();
    receivingGet.mockRejectedValue(new Error('network'));

    const pending = POST(signedRequest(received()));
    await jest.advanceTimersByTimeAsync(1500);
    await pending;
    jest.useRealTimers();

    expect(createInboundEmail).toHaveBeenCalledWith(
      db,
      expect.objectContaining({ body: expect.stringContaining("couldn't be loaded") })
    );
  });

  it('acknowledges other event types without storing anything', async () => {
    const res = await POST(signedRequest({ type: 'email.delivered', data: { email_id: 'x' } }));

    expect(await res.json()).toMatchObject({ processed: false });
    expect(createInboundEmail).not.toHaveBeenCalled();
  });
});
