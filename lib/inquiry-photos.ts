/**
 * Reference photos that clients attach to a booking request.
 *
 * Files go to the private INQUIRY_PHOTOS R2 bucket (no public domain) under
 * inquiries/<inquiryId>/<random>.<ext>, with a row in inquiry_photos. They are
 * only ever served through the admin-only route /api/admin/inquiry-photo.
 */
import type { D1Database } from '../types/cloudflare';

export const MAX_INQUIRY_PHOTOS = 3;
export const MAX_INQUIRY_PHOTO_BYTES = 8 * 1024 * 1024;

type R2PutOptions = { httpMetadata?: { contentType?: string } };
export type PhotoBucket = {
  put: (key: string, value: ArrayBuffer | Uint8Array, options?: R2PutOptions) => Promise<unknown>;
  get: (key: string) => Promise<{ body: ReadableStream; httpMetadata?: { contentType?: string } } | null>;
  delete?: (keys: string | string[]) => Promise<void>;
};

export type InquiryPhoto = {
  id: number;
  inquiry_id: number;
  r2_key: string;
  content_type: string;
  size: number;
  created_at: string;
};

const IMAGE_TYPES: Array<{ type: string; ext: string; match: (b: Uint8Array) => boolean }> = [
  { type: 'image/jpeg', ext: 'jpg', match: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  {
    type: 'image/png',
    ext: 'png',
    match: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  },
  {
    type: 'image/webp',
    ext: 'webp',
    match: (b) =>
      b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
      b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50,
  },
  {
    // HEIC/HEIF from iPhones: "ftyp" box with a heic/heix/mif1/msf1 brand
    type: 'image/heic',
    ext: 'heic',
    match: (b) => {
      if (!(b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70)) return false;
      const brand = String.fromCharCode(b[8], b[9], b[10], b[11]);
      return ['heic', 'heix', 'mif1', 'msf1', 'hevc'].includes(brand);
    },
  },
];

/** Works out the real image type from the file's first bytes; the browser's claim is ignored. */
export function sniffImageType(bytes: Uint8Array): { type: string; ext: string } | null {
  if (bytes.length < 12) return null;
  const found = IMAGE_TYPES.find((candidate) => candidate.match(bytes));
  return found ? { type: found.type, ext: found.ext } : null;
}

export type PhotoCheck =
  | { ok: true; photos: Array<{ bytes: Uint8Array; type: string; ext: string }> }
  | { ok: false; reason: 'too_many' | 'too_large' | 'not_image' };

/** Validates the files from a form: count, size and real image type. Empty file inputs are ignored. */
export async function checkPhotoUploads(entries: FormDataEntryValue[]): Promise<PhotoCheck> {
  const files = entries.filter(
    (entry): entry is File => typeof entry === 'object' && entry !== null && 'arrayBuffer' in entry && (entry as File).size > 0
  );
  if (files.length > MAX_INQUIRY_PHOTOS) return { ok: false, reason: 'too_many' };
  const photos: Array<{ bytes: Uint8Array; type: string; ext: string }> = [];
  for (const file of files) {
    if (file.size > MAX_INQUIRY_PHOTO_BYTES) return { ok: false, reason: 'too_large' };
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.byteLength > MAX_INQUIRY_PHOTO_BYTES) return { ok: false, reason: 'too_large' };
    const kind = sniffImageType(bytes);
    if (!kind) return { ok: false, reason: 'not_image' };
    photos.push({ bytes, ...kind });
  }
  return { ok: true, photos };
}

function randomId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Finds the private photo bucket binding in the Workers environment, if present. */
export function getPhotoBucket(): PhotoBucket | null {
  const looksLikeBucket = (value: unknown): value is PhotoBucket =>
    !!value && typeof (value as PhotoBucket).put === 'function' && typeof (value as PhotoBucket).get === 'function';
  try {
    const symbolContext = (globalThis as Record<symbol, unknown>)[Symbol.for('__cloudflare-context__')] as
      | { env?: Record<string, unknown> }
      | undefined;
    if (looksLikeBucket(symbolContext?.env?.INQUIRY_PHOTOS)) return symbolContext!.env!.INQUIRY_PHOTOS as PhotoBucket;
    const mod = require('@opennextjs/cloudflare');
    const ctx = mod?.getCloudflareContext?.();
    if (looksLikeBucket(ctx?.env?.INQUIRY_PHOTOS)) return ctx.env.INQUIRY_PHOTOS as PhotoBucket;
  } catch {
    // Not running on Workers (tests, plain node)
  }
  return null;
}

/** Stores checked photos for an inquiry. Returns how many were saved. */
export async function saveInquiryPhotos(
  db: D1Database,
  bucket: PhotoBucket,
  inquiryId: number,
  photos: Array<{ bytes: Uint8Array; type: string; ext: string }>
): Promise<number> {
  let saved = 0;
  for (const photo of photos) {
    const key = `inquiries/${inquiryId}/${randomId()}.${photo.ext}`;
    try {
      await bucket.put(key, photo.bytes, { httpMetadata: { contentType: photo.type } });
      await db
        .prepare('INSERT INTO inquiry_photos (inquiry_id, r2_key, content_type, size) VALUES (?, ?, ?, ?)')
        .bind(inquiryId, key, photo.type, photo.bytes.byteLength)
        .run();
      saved++;
    } catch (error) {
      console.error('[inquiry-photos] could not store a photo', error);
    }
  }
  return saved;
}

export async function listInquiryPhotos(db: D1Database, inquiryId: number): Promise<InquiryPhoto[]> {
  try {
    const result = await db
      .prepare('SELECT * FROM inquiry_photos WHERE inquiry_id = ? ORDER BY id')
      .bind(inquiryId)
      .all<InquiryPhoto>();
    return result.results ?? [];
  } catch (error) {
    console.error('[inquiry-photos] could not list photos', error);
    return [];
  }
}

export async function findInquiryPhoto(db: D1Database, id: number): Promise<InquiryPhoto | null> {
  try {
    return (await db.prepare('SELECT * FROM inquiry_photos WHERE id = ?').bind(id).first<InquiryPhoto>()) ?? null;
  } catch {
    return null;
  }
}

/** Removes an inquiry's photo files from the bucket (the rows go with the inquiry). */
export async function deleteInquiryPhotoFiles(db: D1Database, bucket: PhotoBucket, inquiryId: number): Promise<void> {
  const photos = await listInquiryPhotos(db, inquiryId);
  if (photos.length === 0 || typeof bucket.delete !== 'function') return;
  try {
    await bucket.delete(photos.map((photo) => photo.r2_key));
  } catch (error) {
    console.error('[inquiry-photos] could not delete photo files', error);
  }
}
