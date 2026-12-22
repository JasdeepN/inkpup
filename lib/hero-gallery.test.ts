/**
 * @jest-environment node
 *
 * Tests for the home page hero carousel: which pictures it shows, and in what order.
 */
type Item = { src: string; alt?: string; caption?: string; key?: string };

const listGalleryImages = jest.fn();
const getSetting = jest.fn();
const getD1Binding = jest.fn();

jest.mock('./r2-server', () => ({
  listGalleryImages: (...args: unknown[]) => listGalleryImages(...args),
}));
jest.mock('./db/d1', () => ({
  getD1Binding: () => getD1Binding(),
  getSetting: (...args: unknown[]) => getSetting(...args),
}));

function gallery(byCategory: Record<string, Item[]>) {
  listGalleryImages.mockImplementation((category: string) => ({
    asPromise: async () => ({ items: byCategory[category] ?? [], isFallback: false }),
  }));
}

function settings(values: Record<string, string | null>) {
  getD1Binding.mockReturnValue({});
  getSetting.mockImplementation(async (_db: unknown, key: string) => values[key] ?? null);
}

async function heroImages() {
  let mod: typeof import('./hero-gallery') | undefined;
  jest.isolateModules(() => {
    mod = require('./hero-gallery');
  });
  return mod!.getHeroImages();
}

const hero = (name: string, extra: Partial<Item> = {}): Item => ({
  src: `https://r2.example/hero/${name}.webp`,
  key: `hero/${name}.webp`,
  alt: `${name} tattoo`,
  ...extra,
});

beforeEach(() => {
  listGalleryImages.mockReset();
  getSetting.mockReset();
  getD1Binding.mockReset();
  delete process.env.HERO_GALLERY_PREFIX;
  delete process.env.HERO_GALLERY_CATEGORY;
});

describe('getHeroImages', () => {
  it('shows every hero picture when no selection is saved', async () => {
    gallery({ hero: [hero('a'), hero('b'), hero('c')] });
    settings({});

    const items = await heroImages();

    expect(items.map((i) => i.key)).toEqual(['hero/a.webp', 'hero/b.webp', 'hero/c.webp']);
  });

  it('moves the active hero picture to the front', async () => {
    gallery({ hero: [hero('a'), hero('b'), hero('c')] });
    settings({ active_hero_id: 'c.webp' });

    const items = await heroImages();

    expect(items.map((i) => i.key)).toEqual(['hero/c.webp', 'hero/a.webp', 'hero/b.webp']);
  });

  it('shows only the saved carousel selection, in the saved order', async () => {
    gallery({ hero: [hero('a'), hero('b'), hero('c')] });
    settings({ hero_carousel_ids: JSON.stringify(['hero/c.webp', 'hero/a.webp']) });

    const items = await heroImages();

    expect(items.map((i) => i.key)).toEqual(['hero/c.webp', 'hero/a.webp']);
  });

  it('can include work from other gallery sections in the carousel', async () => {
    gallery({
      hero: [hero('a')],
      flash: [{ src: 'https://r2.example/flash/tiger.webp', key: 'flash/tiger.webp', alt: 'Tiger' }],
    });
    settings({ hero_carousel_ids: JSON.stringify(['flash/tiger.webp', 'hero/a.webp']) });

    const items = await heroImages();

    expect(items.map((i) => i.key)).toEqual(['flash/tiger.webp', 'hero/a.webp']);
    expect(listGalleryImages).toHaveBeenCalledWith('flash', { fallback: true });
    expect(listGalleryImages).not.toHaveBeenCalledWith('healed', expect.anything());
  });

  it('falls back to every hero picture when the saved selection was deleted', async () => {
    gallery({ hero: [hero('a'), hero('b')] });
    settings({ hero_carousel_ids: JSON.stringify(['hero/gone.webp']) });

    const items = await heroImages();

    expect(items.map((i) => i.key)).toEqual(['hero/a.webp', 'hero/b.webp']);
  });

  it('ignores a saved selection that is not a list', async () => {
    gallery({ hero: [hero('a'), hero('b')] });
    settings({ hero_carousel_ids: '{"oops":true}', active_hero_id: 'b.webp' });

    const items = await heroImages();

    expect(items.map((i) => i.key)).toEqual(['hero/b.webp', 'hero/a.webp']);
  });

  it('only uses pictures under the configured folder', async () => {
    process.env.HERO_GALLERY_PREFIX = 'home';
    gallery({ hero: [hero('a'), { ...hero('b'), key: 'hero/home/b.webp' }] });
    settings({});

    const items = await heroImages();

    expect(items.map((i) => i.key)).toEqual(['hero/home/b.webp']);
  });

  it('replaces file-name captions and alt text with readable text', async () => {
    gallery({ hero: [hero('a', { alt: 'IMG_2041.jpg', caption: 'IMG_2041.jpg' })] });
    settings({});

    const [item] = await heroImages();

    expect(item.alt).toBe('Tattoo artwork by InkPup Tattoos');
    expect(item.caption).toBeUndefined();
  });

  it('shows the placeholder when there are no hero pictures', async () => {
    gallery({ hero: [] });
    settings({});

    const items = await heroImages();

    expect(items).toEqual([expect.objectContaining({ key: 'hero-broken', src: '/hero-broken.svg' })]);
  });

  it('shows the placeholder when the gallery cannot be read', async () => {
    listGalleryImages.mockImplementation(() => ({
      asPromise: async () => {
        throw new Error('R2 down');
      },
    }));
    settings({});

    const items = await heroImages();

    expect(items).toEqual([expect.objectContaining({ key: 'hero-broken' })]);
  });

  it('still shows every hero picture when the settings database is unavailable', async () => {
    gallery({ hero: [hero('a'), hero('b')] });
    getD1Binding.mockReturnValue(null);

    const items = await heroImages();

    expect(items.map((i) => i.key)).toEqual(['hero/a.webp', 'hero/b.webp']);
  });
});
