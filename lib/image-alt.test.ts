import { cleanImageAlt, isFilenameLikeAlt } from './image-alt';

describe('image alt text', () => {
  it.each(['545 3000x3000', '3000x3000', 'IMG_2041', 'PXL_20250101_123', '780265b7c1d2', '16', '', '   '])(
    'treats "%s" as a file name',
    (value) => {
      expect(isFilenameLikeAlt(value)).toBe(true);
    }
  );

  it.each(['Tiger', 'Healed rose on forearm', 'Wolf flash, 2025'])('keeps "%s"', (value) => {
    expect(isFilenameLikeAlt(value)).toBe(false);
  });

  it('falls back to the caption, then to nothing', () => {
    expect(cleanImageAlt('545 3000x3000', 'Prague at dusk')).toBe('Prague at dusk');
    expect(cleanImageAlt('545 3000x3000', '16 3000x3000')).toBeUndefined();
    expect(cleanImageAlt(' Tiger ', null)).toBe('Tiger');
  });
});
