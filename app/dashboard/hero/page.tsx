import { getD1Binding, getSetting } from '../../../lib/db/d1';
import { listGalleryImages } from '../../../lib/r2-server';
import type { GalleryCategory, GalleryItem } from '../../../lib/gallery-types';
import { cleanImageAlt } from '../../../lib/image-alt';

// The carousel can use the Hero folder and any of the tattoo work in the gallery
const PICKER_CATEGORIES: GalleryCategory[] = ['hero', 'healed', 'available', 'flash', 'art'];
import HeroClient from './HeroClient';
import { D1UnavailableNotice } from '../../../components/admin/D1UnavailableNotice';

export const metadata = {
  title: 'Hero Carousel | Admin',
  description: 'Select images for the homepage hero carousel',
};

export default async function HeroPage() {
  const db = getD1Binding();
  const isD1Available = !!db;
  
  // Get images directly from R2 (source of truth for images)
  const galleries = await Promise.all(
    PICKER_CATEGORIES.map(async (category) => {
      try {
        const result = await listGalleryImages(category).asPromise();
        return result.items.map((item): GalleryItem => ({
          id: item.id,
          src: item.src,
          alt: cleanImageAlt(item.alt, item.caption) ?? 'Tattoo artwork',
          caption: item.caption,
          category,
          size: item.size,
          width: item.width,
          height: item.height,
          lastModified: item.lastModified,
          key: item.key,
        }));
      } catch {
        return [] as GalleryItem[];
      }
    })
  );
  const seen = new Set<string>();
  const heroImages = galleries.flat().filter((item) => {
    const key = item.key || item.id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  
  // Get current carousel selection from D1
  let carouselIds: string[] | null = null;
  if (db) {
    try {
      const value = await getSetting(db, 'hero_carousel_ids');
      if (value) {
        const parsed = JSON.parse(value);
        carouselIds = Array.isArray(parsed) ? parsed : null;
      }
    } catch {
      carouselIds = null;
    }
  }

  return (
    <div className="space-y-6">
      <D1UnavailableNotice 
        isAvailable={isD1Available}
        affectedFeatures={[
          'Hero carousel selection persistence',
          'Image order saving'
        ]}
      />
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-bold">Hero Carousel</h1>
          <p className="text-gray-400 mt-1">
            Pick photos from the Hero folder or any of your gallery work, and set their order
          </p>
        </div>
      </div>

      <HeroClient images={heroImages} carouselIds={carouselIds} />
    </div>
  );
}
