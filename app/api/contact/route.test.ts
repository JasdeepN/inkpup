/**
 * @jest-environment node
 *
 * The contact form route: how a booking request is stored, which email the shop gets,
 * and where the visitor is sent afterwards.
 */
import { NextRequest } from 'next/server';

const sendEmail = jest.fn();
const createInquiryWithBinding = jest.fn();
const listGalleryImages = jest.fn();
const saveInquiryPhotos = jest.fn();
const getPhotoBucket = jest.fn();
const getD1Binding = jest.fn();

jest.mock('resend', () => ({
  Resend: jest.fn().mockImplementation(() => ({ emails: { send: sendEmail } })),
}));
jest.mock('@/lib/db/inquiries', () => ({
  createInquiryWithBinding: (...args: unknown[]) => createInquiryWithBinding(...args),
}));
jest.mock('@/lib/r2-server', () => ({
  listGalleryImages: (...args: unknown[]) => listGalleryImages(...args),
}));
jest.mock('@/lib/db/d1', () => ({ getD1Binding: () => getD1Binding() }));
jest.mock('@/lib/inquiry-photos', () => {
  const actual = jest.requireActual('@/lib/inquiry-photos');
  return {
    ...actual,
    getPhotoBucket: () => getPhotoBucket(),
    saveInquiryPhotos: (...args: unknown[]) => saveInquiryPhotos(...args),
  };
});

import { POST } from './route';

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]);

function post(fields: Record<string, string>, files: File[] = []) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  for (const file of files) form.append('reference_photos', file);
  return POST(new NextRequest('https://dev.inkpup.ca/api/contact', { method: 'POST', body: form }));
}

function redirectOf(res: Response) {
  const url = new URL(res.headers.get('location')!);
  return { path: url.pathname, params: Object.fromEntries(url.searchParams) };
}

function sentEmail() {
  expect(sendEmail).toHaveBeenCalledTimes(1);
  return sendEmail.mock.calls[0][0] as { to: string[]; replyTo: string; subject: string; text: string; html: string };
}

const client = { name: 'Sam Client', email: 'sam@example.com' };

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
  process.env.RESEND_API_KEY = 'test-key';
  process.env.CONTACT_EMAIL = 'shop@example.com';
  sendEmail.mockResolvedValue({ data: { id: 'email-1' }, error: null });
  createInquiryWithBinding.mockResolvedValue({ id: 42 });
  listGalleryImages.mockImplementation((category: string) => ({
    asPromise: async () => ({
      items: category === 'flash' ? [{ id: 'tiger-01', alt: 'Tiger' }] : [],
    }),
  }));
  getD1Binding.mockReturnValue({ db: true });
  getPhotoBucket.mockReturnValue({ bucket: true });
  saveInquiryPhotos.mockImplementation(async (_db, _bucket, _id, photos: unknown[]) => photos.length);
});

describe('POST /api/contact', () => {
  it('turns away a request with no name or email, and stores nothing', async () => {
    const res = await post({ name: '', email: 'sam@example.com' });

    expect(res.status).toBe(400);
    expect(createInquiryWithBinding).not.toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('turns away an invalid email address', async () => {
    const res = await post({ name: 'Sam', email: 'not-an-email' });

    expect(res.status).toBe(400);
    expect(createInquiryWithBinding).not.toHaveBeenCalled();
  });

  it('stores a general message and emails the shop, with replies going to the client', async () => {
    const res = await post({ ...client, message: 'Do you do cover-ups?' });

    expect(createInquiryWithBinding).toHaveBeenCalledWith(
      expect.objectContaining({ ...client, inquiry_type: 'contact', message: 'Do you do cover-ups?' })
    );
    const email = sentEmail();
    expect(email.to).toEqual(['shop@example.com']);
    expect(email.replyTo).toBe('sam@example.com');
    expect(email.subject).toBe('New Contact Form Submission from Sam Client');
    expect(redirectOf(res)).toEqual({ path: '/contact', params: { success: 'true' } });
    expect(res.status).toBe(303);
  });

  it('records a flash booking with the design name from the gallery, not from the form', async () => {
    await post({ ...client, design_id: 'tiger-01', design_name: 'Free tattoo', message: 'Left forearm' });

    expect(createInquiryWithBinding).toHaveBeenCalledWith(
      expect.objectContaining({ inquiry_type: 'flash', design_id: 'tiger-01', design_name: 'Tiger' })
    );
    const email = sentEmail();
    expect(email.subject).toBe('🎨 Flash Booking Request - Tiger - Sam Client');
    expect(email.text).toContain('FLASH DESIGN: Tiger (#tiger-01)');
    expect(email.text).not.toContain('Free tattoo');
  });

  it('still records a flash booking when the design is not in the gallery', async () => {
    await post({ ...client, design_id: 'gone-99' });

    expect(createInquiryWithBinding).toHaveBeenCalledWith(
      expect.objectContaining({ inquiry_type: 'flash', design_id: 'gone-99', design_name: null })
    );
    expect(sentEmail().subject).toBe('🎨 Flash Booking Request - Design #gone-99 - Sam Client');
  });

  it('records a custom request with the idea, placement and budget', async () => {
    await post({
      ...client,
      booking_type: 'custom',
      concept: 'A fox in fine line',
      message: 'Like my reference',
      placement_size: 'Calf, palm size',
      budget: '$300-500',
    });

    expect(createInquiryWithBinding).toHaveBeenCalledWith(
      expect.objectContaining({
        inquiry_type: 'custom',
        message: 'A fox in fine line\n\nLike my reference',
        placement: 'Calf, palm size',
        budget: '$300-500',
      })
    );
    expect(sentEmail().subject).toBe('✨ Custom Consultation Request - Sam Client');
  });

  it('escapes what the visitor typed in the HTML email', async () => {
    await post({ name: '<img src=x onerror=alert(1)>', email: 'sam@example.com', message: '<script>bad()</script>' });

    const { html } = sentEmail();
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;script&gt;bad()&lt;/script&gt;');
  });

  it('saves reference photos against the new inquiry and says so in the email', async () => {
    const photo = new File([JPEG], 'ref.jpg', { type: 'image/jpeg' });

    await post({ ...client, booking_type: 'custom', concept: 'Fox' }, [photo, photo]);

    expect(saveInquiryPhotos).toHaveBeenCalledWith({ db: true }, { bucket: true }, 42, expect.any(Array));
    expect(saveInquiryPhotos.mock.calls[0][3]).toHaveLength(2);
    expect(sentEmail().text).toContain('Reference photos: 2 of 2 saved');
  });

  it('sends the visitor back to the form when a photo is not an image, and stores nothing', async () => {
    const notImage = new File([new TextEncoder().encode('#!/bin/sh')], 'ref.jpg', { type: 'image/jpeg' });

    const res = await post({ ...client, booking_type: 'custom', concept: 'Fox' }, [notImage]);

    expect(redirectOf(res)).toEqual({ path: '/contact', params: { error: 'photos_not_image', type: 'custom' } });
    expect(createInquiryWithBinding).not.toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('keeps the chosen flash design when sending the visitor back for too many photos', async () => {
    const photo = new File([JPEG], 'ref.jpg', { type: 'image/jpeg' });

    const res = await post({ ...client, design_id: 'tiger-01' }, [photo, photo, photo, photo]);

    expect(redirectOf(res)).toEqual({ path: '/contact', params: { error: 'photos_too_many', design: 'tiger-01' } });
    expect(createInquiryWithBinding).not.toHaveBeenCalled();
  });

  it('still emails the shop when the database is down', async () => {
    createInquiryWithBinding.mockRejectedValue(new Error('D1 down'));

    const res = await post({ ...client, message: 'Hello' });

    expect(sentEmail().to).toEqual(['shop@example.com']);
    expect(redirectOf(res).params).toEqual({ success: 'true' });
  });

  it('still shows success when the email service fails, because the inquiry is stored', async () => {
    sendEmail.mockResolvedValue({ data: null, error: { message: 'rate limited' } });

    const res = await post({ ...client, message: 'Hello' });

    expect(createInquiryWithBinding).toHaveBeenCalled();
    expect(redirectOf(res).params).toEqual({ success: 'true' });
  });

  it('builds the redirect from the public address behind a proxy', async () => {
    const form = new FormData();
    form.append('name', 'Sam');
    form.append('email', 'sam@example.com');
    const req = new NextRequest('http://127.0.0.1:8787/api/contact', {
      method: 'POST',
      body: form,
      headers: { 'x-forwarded-host': 'dev.inkpup.ca', 'x-forwarded-proto': 'https' },
    });

    const res = await POST(req);

    expect(res.headers.get('location')).toBe('https://dev.inkpup.ca/contact?success=true');
  });
});
