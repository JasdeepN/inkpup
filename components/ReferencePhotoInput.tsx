'use client';

import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';

const MAX_FILES = 3;
const MAX_WIDTH = 1600;

/** Shrinks a phone photo before upload so it sends quickly. HEIC and failures are sent as they are. */
async function shrinkImage(file: File): Promise<File> {
  if (typeof window === 'undefined' || typeof createImageBitmap !== 'function') return file;
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_WIDTH / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size < 1.5 * 1024 * 1024) {
      bitmap.close?.();
      return file;
    }
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const blob: Blob | null = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    if (!blob || blob.size >= file.size) return file;
    const name = file.name.replace(/\.[^.]+$/, '') + '.jpg';
    return new File([blob], name, { type: 'image/jpeg' });
  } catch {
    return file;
  }
}

/**
 * Lets a client attach up to three reference photos to a booking request.
 * The files go with the normal form post; nothing uploads until they press Send.
 */
export default function ReferencePhotoInput({ hint }: { hint?: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [names, setNames] = useState<string[]>([]);
  const [warning, setWarning] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const picked = Array.from(input.files ?? []);
    setWarning(null);
    let files = picked;
    if (files.length > MAX_FILES) {
      files = files.slice(0, MAX_FILES);
      setWarning(`Only the first ${MAX_FILES} photos will be sent.`);
    }
    setBusy(true);
    const shrunk = await Promise.all(files.map(shrinkImage));
    setBusy(false);
    try {
      const transfer = new DataTransfer();
      shrunk.forEach((file) => transfer.items.add(file));
      input.files = transfer.files;
    } catch {
      // Older browsers can't replace the file list; the originals are sent instead
    }
    setNames(shrunk.map((file) => file.name));
  };

  return (
    <label className="flex flex-col text-sm">
      <span>Reference photos (optional, up to {MAX_FILES})</span>
      <input
        ref={inputRef}
        type="file"
        name="reference_photos"
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
        multiple
        onChange={handleChange}
        data-testid="contact-reference-photos"
        className="mt-1 p-2 border rounded bg-surface text-primary"
      />
      <span className="text-xs text-muted mt-1">
        {hint ?? 'Photos of the placement or designs you like help me quote and plan. Only I can see them.'}
      </span>
      {busy && <span className="text-xs text-muted mt-1">Preparing photos…</span>}
      {!busy && names.length > 0 && (
        <span className="text-xs text-muted mt-1">{names.length} photo{names.length === 1 ? '' : 's'} ready to send</span>
      )}
      {warning && <span className="text-xs mt-1" role="alert">{warning}</span>}
    </label>
  );
}
