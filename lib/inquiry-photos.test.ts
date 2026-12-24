/**
 * @jest-environment node
 */
import { checkPhotoUploads, sniffImageType, saveInquiryPhotos, MAX_INQUIRY_PHOTO_BYTES } from './inquiry-photos';

const jpeg = () => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1]);
const png = () => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]);
const webp = () => new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50, 0x56]);
const heic = () => new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63, 0]);

function fileOf(bytes: Uint8Array, name = 'photo.jpg', type = 'image/jpeg') {
  return new File([bytes], name, { type });
}

describe('inquiry photo checks', () => {
  it('recognises real image types from their bytes', () => {
    expect(sniffImageType(jpeg())?.type).toBe('image/jpeg');
    expect(sniffImageType(png())?.type).toBe('image/png');
    expect(sniffImageType(webp())?.type).toBe('image/webp');
    expect(sniffImageType(heic())?.type).toBe('image/heic');
    expect(sniffImageType(new TextEncoder().encode('<svg onload=alert(1)></svg>'))).toBeNull();
  });

  it('ignores empty file inputs', async () => {
    const result = await checkPhotoUploads([new File([], ''), 'text value']);
    expect(result).toEqual({ ok: true, photos: [] });
  });

  it('accepts up to three photos', async () => {
    const result = await checkPhotoUploads([fileOf(jpeg()), fileOf(png()), fileOf(webp())]);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.photos.map((p) => p.ext)).toEqual(['jpg', 'png', 'webp']);
  });

  it('rejects more than three', async () => {
    const result = await checkPhotoUploads([1, 2, 3, 4].map(() => fileOf(jpeg())));
    expect(result).toEqual({ ok: false, reason: 'too_many' });
  });

  it('rejects files that only claim to be images', async () => {
    const fake = fileOf(new TextEncoder().encode('<html>not a photo</html>'), 'x.jpg', 'image/jpeg');
    expect(await checkPhotoUploads([fake])).toEqual({ ok: false, reason: 'not_image' });
  });

  it('rejects files over the size limit', async () => {
    const big = new Uint8Array(MAX_INQUIRY_PHOTO_BYTES + 1);
    big.set(jpeg());
    expect(await checkPhotoUploads([fileOf(big)])).toEqual({ ok: false, reason: 'too_large' });
  });

  it('stores each photo under the inquiry with a random key', async () => {
    const put = jest.fn().mockResolvedValue(undefined);
    const run = jest.fn().mockResolvedValue({ success: true });
    const bind = jest.fn().mockReturnValue({ run });
    const db = { prepare: jest.fn().mockReturnValue({ bind }) } as any;
    const saved = await saveInquiryPhotos(db, { put, get: jest.fn() }, 42, [
      { bytes: jpeg(), type: 'image/jpeg', ext: 'jpg' },
    ]);
    expect(saved).toBe(1);
    const key = put.mock.calls[0][0] as string;
    expect(key).toMatch(/^inquiries\/42\/[0-9a-f]{32}\.jpg$/);
    expect(bind).toHaveBeenCalledWith(42, key, 'image/jpeg', jpeg().byteLength);
  });
});
