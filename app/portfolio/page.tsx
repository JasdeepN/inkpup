import GalleryView from '../../components/GalleryView';
import { listGalleryImages } from '../../lib/r2-server';
import type { GalleryCategory, GalleryItem } from '../../lib/gallery-types';
import { createPageMetadata } from '../../lib/site-metadata';
import RevealOnScroll from '../../components/animations/RevealOnScroll';

export async function generateMetadata() {
  return createPageMetadata({
    title: `Portfolio — InkPup Tattoos`,
    description: `Browse healed pieces, available designs, flash, and fine art from InkPup Tattoos.`,
  });
}

// Read the gallery on each request so new uploads show up without a redeploy
export const dynamic = 'force-dynamic';

const DEFAULT_CATEGORY: GalleryCategory = 'healed';
// Tabs in the order they're tried when picking which one to open on
const TAB_ORDER: GalleryCategory[] = ['healed', 'available', 'flash', 'art'];
const EXCLUDED_CATEGORIES: GalleryCategory[] = ['hero'];

function filterExcludedCategories(items: GalleryItem[]): GalleryItem[] {
  return items.filter(item => !EXCLUDED_CATEGORIES.includes(item.category));
}

async function loadCategory(category: GalleryCategory) {
  const legacyResult = listGalleryImages(category);
  return typeof (legacyResult as { asPromise?: () => Promise<any> })?.asPromise === 'function'
    ? await legacyResult.asPromise()
    : await legacyResult;
}

export default async function PortfolioPage() {
  // Open on the first tab that has work in it, rather than an empty "Healed" tab
  let initialCategory = DEFAULT_CATEGORY;
  let resolved = await loadCategory(DEFAULT_CATEGORY);
  if (!resolved.items?.length) {
    for (const category of TAB_ORDER.filter((c) => c !== DEFAULT_CATEGORY)) {
      try {
        const candidate = await loadCategory(category);
        if (candidate.items?.length) {
          initialCategory = category;
          resolved = candidate;
          break;
        }
      } catch {
        // Keep the default tab if another category can't be read
      }
    }
  }

  return (
    <section className="portfolio-gallery">
      <RevealOnScroll delay={0}>
        <div className="portfolio-gallery__intro">
          <h2 className="portfolio-gallery__title">Portfolio</h2>
          <p className="portfolio-gallery__subtitle">Browse healed pieces, available designs, flash, and fine art!</p>
        </div>
      </RevealOnScroll>
      <RevealOnScroll delay={100}>
        <GalleryView
          initialCategory={initialCategory}
          initialData={{
            items: filterExcludedCategories(resolved.items),
            fallback: resolved.isFallback,
            fallbackReason: resolved.fallbackReason,
            usedBundledFallback: resolved.usedBundledFallback,
            credentialStatus: resolved.credentialStatus,
          }}
        />
      </RevealOnScroll>
    </section>
  );
}

