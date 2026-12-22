/**
 * @jest-environment node
 *
 * Client reference photos sit in a private bucket. This route is the only way to see
 * them, so it must serve them to a signed-in admin and to nobody else.
 */
import { createTestD1 } from '../../../../../tests/helpers/sqlite-d1';

let sessionCookie: string | undefined;
let db: ReturnType<typeof createTestD1> | null;
let bucket: { get: jest.Mock } | null;

jest.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (sessionCookie && name === 'ink-admin-session' ? { value: sessionCookie } : undefined),
  }),
}));
jest.mock('@/lib/db/d1', () => ({ getD1Binding: () => db }));
jest.mock('@/lib/inquiry-photos', () => ({
  ...jest.requireActual('@/lib/inquiry-photos'),
  getPhotoBucket: () => bucket,
}));

import { GET } from './route';
import { createSessionToken } from '@/lib/admin-auth';

const PHOTO = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

function request(id: string) {
  return GET(new Request(`https://dev.admin.inkpup.ca/api/admin/inquiry-photo/${id}`), {
    params: Promise.resolve({ id }),
  });
}

let photoId: number;

beforeEach(() => {
  process.env.ADMIN_PORTAL_PASSWORD = 'test-password';
  process.env.ADMIN_SESSION_SECRET = 'test-session-secret-0123456789';
  sessionCookie = undefined;
  db = createTestD1();
  db.raw
    .prepare("INSERT INTO inquiries (name, email, inquiry_type, status) VALUES ('Sam', 'sam@example.com', 'custom', 'unread')")
    .run();
  const info = db.raw
    .prepare('INSERT INTO inquiry_photos (inquiry_id, r2_key, content_type, size) VALUES (1, ?, ?, ?)')
    .run('inquiries/1/abc.jpg', 'image/jpeg', PHOTO.length);
  photoId = Number(info.lastInsertRowid);
  bucket = { get: jest.fn(async (key: string) => (key === 'inquiries/1/abc.jpg' ? { body: PHOTO } : null)) };
});

describe('GET /api/admin/inquiry-photo/[id]', () => {
  it('serves the photo to a signed-in admin, never cached and never sniffed as another type', async () => {
    sessionCookie = createSessionToken();

    const res = await request(String(photoId));

    expect(res.status).toBe(200);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(PHOTO);
    expect(res.headers.get('content-type')).toBe('image/jpeg');
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  });

  it('answers "not found" to someone who is not signed in, without touching storage', async () => {
    const res = await request(String(photoId));

    expect(res.status).toBe(404);
    expect(bucket!.get).not.toHaveBeenCalled();
  });

  it('answers "not found" to a forged or expired session', async () => {
    sessionCookie = createSessionToken().replace(/.$/, (c) => (c === 'a' ? 'b' : 'a'));
    expect((await request(String(photoId))).status).toBe(404);

    sessionCookie = createSessionToken(Date.now() - 1000 * 60 * 60 * 24 * 365);
    expect((await request(String(photoId))).status).toBe(404);

    expect(bucket!.get).not.toHaveBeenCalled();
  });

  it('answers "not found" for an id that is not a whole number or has no photo', async () => {
    sessionCookie = createSessionToken();

    expect((await request('1 OR 1=1')).status).toBe(404);
    expect((await request('-1')).status).toBe(404);
    expect((await request('999')).status).toBe(404);
  });

  it('says storage is unavailable rather than failing when the bucket is not set up', async () => {
    sessionCookie = createSessionToken();
    bucket = null;

    expect((await request(String(photoId))).status).toBe(503);
  });
});
