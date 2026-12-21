/**
 * Picks readable alt text for a gallery image. Upload tools often leave the file
 * name as the title (for example "545 3000x3000" or "IMG_2041"), which means
 * nothing to a visitor or a screen reader, so those are dropped.
 */
const FILENAME_LIKE = [
  /^\d+\s*\d+\s*[x×]\s*\d+$/i, // "545 3000x3000"
  /^\d+\s*[x×]\s*\d+$/i, // "3000x3000"
  /^(img|dsc|pxl|photo|image|screenshot)[\s_-]*\d+/i, // camera and phone names
  /^[0-9a-f]{8,}$/i, // hashes
  /^\d+$/, // bare numbers
];

export function isFilenameLikeAlt(value: string | null | undefined): boolean {
  const text = value?.trim();
  if (!text) return true;
  return FILENAME_LIKE.some((pattern) => pattern.test(text));
}

export function cleanImageAlt(alt?: string | null, caption?: string | null): string | undefined {
  if (!isFilenameLikeAlt(alt)) return alt!.trim();
  if (!isFilenameLikeAlt(caption)) return caption!.trim();
  return undefined;
}
