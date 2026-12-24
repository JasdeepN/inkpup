/**
 * @jest-environment node
 *
 * The admin inbox workflows, run against a real SQLite database built from the
 * project's migrations: replying to a client, turning an inquiry into a customer,
 * recording deposits, and cleaning up. Only email sending, photo storage and the
 * page cache are stand-ins.
 */
import { createTestD1 } from '../tests/helpers/sqlite-d1';
import type { D1Database } from '../types/cloudflare';

const sendEmail = jest.fn();
const assertAdminSession = jest.fn();
let db: ReturnType<typeof createTestD1>;
const deletedPhotoKeys: string[] = [];

jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }));
jest.mock('resend', () => ({
  Resend: jest.fn().mockImplementation(() => ({ emails: { send: sendEmail } })),
}));
jest.mock('./admin-session', () => ({
  assertAdminSession: () => assertAdminSession(),
}));
jest.mock('./db/d1', () => ({
  ...jest.requireActual('./db/d1'),
  getD1Binding: () => db,
}));
jest.mock('./inquiry-photos', () => ({
  ...jest.requireActual('./inquiry-photos'),
  getPhotoBucket: () => ({
    put: jest.fn(),
    get: jest.fn(),
    delete: async (key: string | string[]) => {
      deletedPhotoKeys.push(...(Array.isArray(key) ? key : [key]));
    },
  }),
}));

import { createInquiry, getInquiryById } from './db/inquiries';
import {
  sendReplyAction,
  createCustomerFromInquiryAction,
  updateInquiryStatusAction,
  updateInquiryAppointmentAction,
  saveUnifiedNotesAction,
  deleteInquiryAction,
} from './admin-actions-inquiries';
import {
  createDepositAction,
  markDepositReceivedAction,
  markDepositRefundedAction,
  deleteDepositAction,
  getTotalDepositsAction,
} from './admin-actions-deposits';
import { deleteCustomerAction, getCustomerWithDepositsAction } from './admin-actions-customers';
import { createTemplateAction, deleteTemplateAction } from './admin-actions-templates';
import { createStyleAction, updateHeroCarouselAction, getHeroCarouselIds } from './admin-actions-pricing';
import { getStyles, getSetting } from './db/d1';

async function newInquiry(overrides: Partial<Parameters<typeof createInquiry>[1]> = {}) {
  const created = await createInquiry(db as unknown as D1Database, {
    name: 'Sam Client',
    email: 'sam@example.com',
    phone: '555-0101',
    inquiry_type: 'flash',
    design_id: 'tiger-01',
    design_name: 'Tiger',
    message: 'Left forearm please',
    ...overrides,
  } as Parameters<typeof createInquiry>[1]);
  return created!.id;
}

const row = <T>(sql: string, ...args: unknown[]) => db.raw.prepare(sql).get(...(args as never[])) as T;
const rows = <T>(sql: string, ...args: unknown[]) => db.raw.prepare(sql).all(...(args as never[])) as T[];

function form(fields: Record<string, string | number>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, String(v));
  return f;
}

beforeEach(() => {
  db = createTestD1();
  jest.clearAllMocks();
  deletedPhotoKeys.length = 0;
  assertAdminSession.mockResolvedValue(undefined);
  sendEmail.mockResolvedValue({ data: { id: 'sent-1' }, error: null });
  process.env.RESEND_API_KEY = 'test-key';
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

describe('replying to a client', () => {
  it('emails the client with the template filled in, logs the reply and marks the inquiry replied', async () => {
    const id = await newInquiry();

    const result = await sendReplyAction(id, null, 'About {{design}}', 'Hi {{name}}, {{design}} is still available.');

    expect(result).toEqual({ success: 'Reply sent successfully' });
    expect(sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: ['sam@example.com'],
        subject: 'About Tiger',
        text: 'Hi Sam Client, Tiger is still available.',
      })
    );
    const logged = rows<{ direction: string; subject: string }>(
      'SELECT direction, subject FROM inquiry_emails WHERE inquiry_id = ?',
      id
    );
    expect(logged).toEqual([{ direction: 'outbound', subject: 'About Tiger' }]);
    const inquiry = row<{ status: string; replied_at: string | null }>('SELECT status, replied_at FROM inquiries WHERE id = ?', id);
    expect(inquiry.status).toBe('replied');
    expect(inquiry.replied_at).not.toBeNull();
  });

  it('records nothing and leaves the status alone when the email fails to send', async () => {
    const id = await newInquiry();
    sendEmail.mockResolvedValue({ data: null, error: { message: 'rejected' } });

    const result = await sendReplyAction(id, null, 'Hi', 'Body');

    expect(result).toEqual({ error: 'Failed to send email' });
    expect(rows('SELECT id FROM inquiry_emails')).toHaveLength(0);
    expect(row<{ status: string }>('SELECT status FROM inquiries WHERE id = ?', id).status).toBe('unread');
  });

  it('refuses to send when the admin is not signed in', async () => {
    const id = await newInquiry();
    assertAdminSession.mockRejectedValue(new Error('Not signed in'));

    await expect(sendReplyAction(id, null, 'Hi', 'Body')).rejects.toThrow('Not signed in');
    expect(sendEmail).not.toHaveBeenCalled();
  });
});

describe('moving an inquiry along', () => {
  it('saves a valid status and refuses one that does not exist', async () => {
    const id = await newInquiry();

    expect(await updateInquiryStatusAction(id, 'deposit_received')).toEqual({ success: 'Status updated' });
    expect(await updateInquiryStatusAction(id, 'paid_in_bitcoin' as never)).toEqual({ error: 'Invalid status' });

    expect(row<{ status: string }>('SELECT status FROM inquiries WHERE id = ?', id).status).toBe('deposit_received');
  });

  it('saves and clears the agreed appointment time, and refuses a malformed one', async () => {
    const id = await newInquiry();

    expect(await updateInquiryAppointmentAction(id, '2027-01-05T14:00')).toEqual({ success: 'Appointment saved' });
    expect(row<{ appointment_at: string }>('SELECT appointment_at FROM inquiries WHERE id = ?', id).appointment_at).toBe(
      '2027-01-05T14:00'
    );

    expect(await updateInquiryAppointmentAction(id, 'next tuesday')).toEqual({ error: 'Pick a date and time' });
    expect(await updateInquiryAppointmentAction(id, '')).toEqual({ success: 'Appointment cleared' });
    expect(row<{ appointment_at: string | null }>('SELECT appointment_at FROM inquiries WHERE id = ?', id).appointment_at).toBeNull();
  });
});

describe('turning an inquiry into a customer', () => {
  it('creates the customer from the inquiry, links them and copies the notes', async () => {
    const id = await newInquiry();
    db.raw.prepare("UPDATE inquiries SET notes = 'Prefers mornings' WHERE id = ?").run(id);

    const { customer, error } = await createCustomerFromInquiryAction(id);

    expect(error).toBeUndefined();
    expect(customer).toMatchObject({ email: 'sam@example.com', name: 'Sam Client', phone: '555-0101', notes: 'Prefers mornings' });
    const inquiry = row<{ customer_id: number; status: string }>('SELECT customer_id, status FROM inquiries WHERE id = ?', id);
    expect(inquiry).toEqual({ customer_id: customer!.id, status: 'customer_created' });
  });

  it('reuses the existing customer when a returning client books again', async () => {
    const first = await newInquiry();
    const second = await newInquiry({ design_id: 'rose-02', design_name: 'Rose' });

    const a = await createCustomerFromInquiryAction(first);
    const b = await createCustomerFromInquiryAction(second);

    expect(b.customer!.id).toBe(a.customer!.id);
    expect(rows('SELECT id FROM customers')).toHaveLength(1);
  });

  it('saves notes on the customer once the inquiry is linked', async () => {
    const id = await newInquiry();
    const { customer } = await createCustomerFromInquiryAction(id);

    await saveUnifiedNotesAction(id, 'Allergic to latex gloves');

    expect(row<{ notes: string }>('SELECT notes FROM customers WHERE id = ?', customer!.id).notes).toBe('Allergic to latex gloves');
  });
});

describe('deposits', () => {
  async function customerWithInquiry() {
    const inquiryId = await newInquiry();
    const { customer } = await createCustomerFromInquiryAction(inquiryId);
    return { inquiryId, customerId: customer!.id };
  }

  function depositIds() {
    return rows<{ id: number }>('SELECT id FROM deposits ORDER BY id').map((d) => d.id);
  }

  const totalOf = (customerId: number) =>
    row<{ total_deposits: number }>('SELECT total_deposits FROM customers WHERE id = ?', customerId).total_deposits;

  it('records a deposit, and only counts it in the customer total once received', async () => {
    const { inquiryId, customerId } = await customerWithInquiry();

    const result = await createDepositAction(null, form({ customer_id: customerId, inquiry_id: inquiryId, amount: '100' }));
    expect(result).toEqual({ success: 'Deposit recorded successfully' });
    expect(totalOf(customerId)).toBe(0);

    const [depositId] = depositIds();
    await markDepositReceivedAction(depositId);

    expect(totalOf(customerId)).toBe(100);
    const deposit = row<{ status: string; received_at: string | null }>('SELECT status, received_at FROM deposits WHERE id = ?', depositId);
    expect(deposit.status).toBe('received');
    expect(deposit.received_at).not.toBeNull();
  });

  it('takes a refunded deposit out of the customer total and the received total', async () => {
    const { customerId } = await customerWithInquiry();
    await createDepositAction(null, form({ customer_id: customerId, amount: '80', status: 'received' }));
    await createDepositAction(null, form({ customer_id: customerId, amount: '50', status: 'received' }));
    expect(totalOf(customerId)).toBe(130);

    await markDepositRefundedAction(depositIds()[0]);

    expect(totalOf(customerId)).toBe(50);
    expect(await getTotalDepositsAction()).toMatchObject({ total: 50, count: 1 });
  });

  it('refuses a zero or negative amount', async () => {
    const { customerId } = await customerWithInquiry();

    const result = await createDepositAction(null, form({ customer_id: customerId, amount: '-20' }));

    expect(result).toHaveProperty('fieldErrors.amount');
    expect(depositIds()).toHaveLength(0);
  });

  it('updates the customer total when a received deposit is deleted', async () => {
    const { customerId } = await customerWithInquiry();
    await createDepositAction(null, form({ customer_id: customerId, amount: '75', status: 'received' }));

    expect(await deleteDepositAction(depositIds()[0])).toEqual({ success: 'Deposit deleted' });

    expect(totalOf(customerId)).toBe(0);
  });

  it('shows the customer with their deposits', async () => {
    const { customerId } = await customerWithInquiry();
    await createDepositAction(null, form({ customer_id: customerId, amount: '60', status: 'received', reference: 'ET-1' }));

    const { customer } = await getCustomerWithDepositsAction(customerId);

    expect(customer).toMatchObject({ id: customerId, total_deposits: 60 });
    expect(customer!.deposits).toEqual([expect.objectContaining({ amount: 60, reference: 'ET-1' })]);
  });
});

describe('cleaning up', () => {
  it('deletes an inquiry with its emails, photo records and stored photo files', async () => {
    const id = await newInquiry();
    await sendReplyAction(id, null, 'Hi', 'Body');
    db.raw
      .prepare('INSERT INTO inquiry_photos (inquiry_id, r2_key, content_type, size) VALUES (?, ?, ?, ?)')
      .run(id, `inquiries/${id}/abc.jpg`, 'image/jpeg', 1000);

    expect(await deleteInquiryAction(id)).toEqual({ success: 'Inquiry deleted' });

    expect(await getInquiryById(db as unknown as D1Database, id)).toBeNull();
    expect(rows('SELECT id FROM inquiry_emails')).toHaveLength(0);
    expect(rows('SELECT id FROM inquiry_photos')).toHaveLength(0);
    expect(deletedPhotoKeys).toEqual([`inquiries/${id}/abc.jpg`]);
  });

  it('deletes a customer with their deposits but keeps their inquiries', async () => {
    const inquiryId = await newInquiry();
    const { customer } = await createCustomerFromInquiryAction(inquiryId);
    await createDepositAction(null, form({ customer_id: customer!.id, amount: '40' }));

    await deleteCustomerAction(customer!.id);

    expect(rows('SELECT id FROM customers')).toHaveLength(0);
    expect(rows('SELECT id FROM deposits')).toHaveLength(0);
    expect(row<{ customer_id: number | null }>('SELECT customer_id FROM inquiries WHERE id = ?', inquiryId).customer_id).toBeNull();
  });
});

describe('email templates', () => {
  it('only accepts lowercase slugs, and will not delete a default template', async () => {
    const bad = await createTemplateAction(null, form({ slug: 'Not Valid!', name: 'X', subject: 'S', body: 'B' }));
    expect(bad).toHaveProperty('fieldErrors.slug');

    const defaultTemplate = row<{ id: number }>('SELECT id FROM email_templates WHERE is_default = 1 LIMIT 1');
    const result = await deleteTemplateAction(defaultTemplate.id);

    expect(result).toHaveProperty('error');
    expect(row('SELECT id FROM email_templates WHERE id = ?', defaultTemplate.id)).toBeDefined();
  });
});

describe('pricing and the home page carousel', () => {
  it('adds a new style that the price estimator then reads, with its multiplier', async () => {
    const result = await createStyleAction(null, form({ id: 'ornamental', label: 'Ornamental', multiplier: '1.3', sort_order: 9 }));

    expect(result).toEqual({ success: true });
    const styles = await getStyles(db as unknown as D1Database);
    expect(styles).toEqual(expect.arrayContaining([expect.objectContaining({ id: 'ornamental', label: 'Ornamental', multiplier: 1.3 })]));
  });

  it('refuses a style with a bad id or a colour profile that does not exist', async () => {
    const badId = await createStyleAction(null, form({ id: 'Ornamental', label: 'Ornamental', multiplier: '1.3' }));
    const badColour = await createStyleAction(
      null,
      form({ id: 'ornamental', label: 'Ornamental', multiplier: '1.3', recommended_color_type: 'neon_glitter' })
    );

    expect(badId).toHaveProperty('fieldErrors.id');
    expect(badColour).toHaveProperty('fieldErrors.recommended_color_type');
    expect(row('SELECT id FROM styles WHERE id = ?', 'ornamental')).toBeUndefined();
  });

  it('saves the carousel picks in order and makes the first one the active hero', async () => {
    const keys = ['flash/tiger.webp', 'hero/a.webp'];

    expect(await updateHeroCarouselAction(null, form({ image_keys: JSON.stringify(keys) }))).toEqual({ success: true });

    expect(await getHeroCarouselIds()).toEqual(keys);
    expect(await getSetting(db as unknown as D1Database, 'active_hero_id')).toBe('flash/tiger.webp');
  });

  it('refuses an empty carousel selection and keeps the old one', async () => {
    await updateHeroCarouselAction(null, form({ image_keys: JSON.stringify(['hero/a.webp']) }));

    const result = await updateHeroCarouselAction(null, form({ image_keys: '[]' }));

    expect(result).toHaveProperty('error');
    expect(await getHeroCarouselIds()).toEqual(['hero/a.webp']);
  });
});
