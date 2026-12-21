"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SyntheticEvent, TouchEvent as ReactTouchEvent } from 'react';
import type { GalleryItem, GalleryCategory } from '../lib/gallery-types';
import { GALLERY_CATEGORIES, getCategoryLabel } from '../lib/gallery-types';
import Gallery from './Gallery';
import SmartImage from './SmartImage';
import { supportsViewTransitions, startViewTransition, setTransitionName } from '../lib/animations/viewTransitions';
import { isGalleryCaptionsEnabled } from '../lib/featureFlags';
import type { GalleryFallbackReason } from '../lib/r2-server';

export type GalleryFallbackCode = GalleryFallbackReason | 'unexpected_error';

type GalleryViewProps = {
  readonly initialCategory: GalleryCategory;
  readonly initialData: {
    items: GalleryItem[];
    fallback: boolean;
    fallbackReason?: GalleryFallbackCode;
    usedBundledFallback: boolean;
    credentialStatus?: {
      accountId: boolean;
      bucket: boolean;
      accessKey: boolean;
      secretAccessKey: boolean;
    };
  };
};

type GalleryRecord = Partial<Record<GalleryCategory, GalleryItem[]>>;
type FallbackRecord = Partial<Record<GalleryCategory, {
  fallback: boolean;
  fallbackReason?: GalleryFallbackCode;
  usedBundledFallback: boolean;
  credentialStatus?: {
    accountId: boolean;
    bucket: boolean;
    accessKey: boolean;
    secretAccessKey: boolean;
  };
}>>;

export default function GalleryView({ initialCategory, initialData }: GalleryViewProps) {
  const captionsEnabled = isGalleryCaptionsEnabled();
  const [activeCategory, setActiveCategory] = useState<GalleryCategory>(initialCategory);
  const [itemsByCategory, setItemsByCategory] = useState<GalleryRecord>({ [initialCategory]: initialData.items });
  const [fallbackByCategory, setFallbackByCategory] = useState<FallbackRecord>({
    [initialCategory]: {
      fallback: initialData.fallback,
      fallbackReason: initialData.fallbackReason,
      usedBundledFallback: initialData.usedBundledFallback,
      credentialStatus: initialData.credentialStatus,
    },
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<GalleryItem | null>(null);
  const [imageMeta, setImageMeta] = useState<{ naturalWidth: number; naturalHeight: number } | null>(null);
  const [modalSize, setModalSize] = useState<{ width: number; height: number } | null>(null);
  const lastTriggerRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const items = useMemo(() => itemsByCategory[activeCategory] ?? [], [activeCategory, itemsByCategory]);
  const fallbackState = fallbackByCategory[activeCategory] ?? { fallback: false, usedBundledFallback: false };
  const fallbackDetail = useMemo(() => {
    switch (fallbackState.fallbackReason) {
      case 'missing_credentials':
        return 'We need to refresh our storage credentials to resume live updates.';
      case 'client_initialization_failed':
        return 'Our storage client could not initialize; we are investigating the connection.';
      case 'r2_fetch_failed':
        return 'Cloudflare R2 is currently unreachable, so image updates may be delayed.';
      case 'unexpected_error':
        return 'An unexpected error occurred while retrieving live images.';
      default:
        return null;
    }
  }, [fallbackState.fallbackReason]);

  const fetchCategory = useCallback(async (category: GalleryCategory) => {
    if (itemsByCategory[category]) {
      setActiveCategory(category);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const res = await fetch(`/api/gallery?category=${category}`, { cache: 'no-store' });
      if (!res.ok) {
        throw new Error(`Could not load ${category} artwork.`);
      }
      const payload = (await res.json()) as {
        items: GalleryItem[];
        fallback?: boolean;
        fallbackReason?: GalleryFallbackCode;
        usedBundledFallback?: boolean;
        credentialStatus?: {
          accountId: boolean;
          bucket: boolean;
          accessKey: boolean;
          secretAccessKey: boolean;
        };
      };
      setItemsByCategory((prev) => ({ ...prev, [category]: payload.items }));
      setFallbackByCategory((prev) => ({
        ...prev,
        [category]: {
          fallback: Boolean(payload.fallback),
          fallbackReason: payload.fallbackReason,
          usedBundledFallback: Boolean(payload.usedBundledFallback),
          credentialStatus: payload.credentialStatus,
        },
      }));
      setActiveCategory(category);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to load gallery.';
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [itemsByCategory]);

  const closeModal = useCallback(() => {
    const trigger = lastTriggerRef.current;
    const thumbImg = trigger?.querySelector('.gallery-card__img') as HTMLElement | null;

    const closeLogic = () => {
      setSelected(null);
      setImageMeta(null);
      setModalSize(null);
    };

    const cleanup = () => {
      if (thumbImg) {
        // Remove view-transition-name to avoid conflicts
        thumbImg.style.viewTransitionName = '';
      }
      if (trigger) {
        trigger.focus();
        lastTriggerRef.current = null;
      }
    };

    if (supportsViewTransitions()) {
      startViewTransition(closeLogic).then(cleanup);
    } else {
      closeLogic();
      cleanup();
    }
  }, []);

  const updateModalSize = useCallback(
    (dimensions: { naturalWidth: number; naturalHeight: number }) => {
      if (typeof window === 'undefined') return;
      const maxWidth = Math.min(window.innerWidth * 0.9, 960);
      const maxHeight = Math.min(window.innerHeight * 0.9, 720);

      const scale = Math.min(
        maxWidth / dimensions.naturalWidth,
        maxHeight / dimensions.naturalHeight,
        1,
      );

      const width = Math.max(280, Math.round(dimensions.naturalWidth * scale));
      const height = Math.max(280, Math.round(dimensions.naturalHeight * scale));
      setModalSize({ width, height });
    },
    [],
  );

  useEffect(() => {
    if (!imageMeta) return;

    const handleResize = () => updateModalSize(imageMeta);
    handleResize();

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [imageMeta, updateModalSize]);

  const handleImageLoad = useCallback(
    (img: HTMLImageElement) => {
      const dimensions = { naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight };
      setImageMeta(dimensions);
      updateModalSize(dimensions);
    },
    [updateModalSize],
  );

  useEffect(() => {
    if (!selected) {
      setImageMeta(null);
      setModalSize(null);
    }
  }, [selected]);

  const handleSelect = useCallback((item: GalleryItem, trigger: HTMLButtonElement) => {
    lastTriggerRef.current = trigger;
    // Progressive enhancement: use View Transitions API if supported
    if (supportsViewTransitions()) {
      const thumbImg = trigger.querySelector('.gallery-card__img') as HTMLElement | null;
      if (thumbImg) {
        setTransitionName(thumbImg, 'gallery-img');
      }
      // Wrap state update in view transition
      void startViewTransition(() => {
        setSelected(item);
      });
    } else {
      setSelected(item);
    }
  }, []);

  // Show the viewer as a real modal: it goes on the top layer (above the sticky
  // header), gets a dimmed backdrop, traps focus and closes on Escape.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!selected || !dialog) return;
    if (!dialog.open) {
      try {
        if (typeof dialog.showModal !== 'function') throw new Error('showModal unsupported');
        dialog.showModal();
      } catch {
        // Older browsers (and jsdom) show it as a plain open dialog
        dialog.setAttribute('open', '');
      }
    }
    const root = document.documentElement;
    const previousOverflow = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => {
      root.style.overflow = previousOverflow;
    };
  }, [selected]);

  // Phase 2.1: Navigate to next/previous image with View Transitions
  const navigateImage = useCallback((direction: 'next' | 'prev') => {
    if (!selected) return;
    const currentIndex = items.findIndex(item => item.id === selected.id || item.src === selected.src);
    if (currentIndex === -1) return;
    
    const nextIndex = direction === 'next' 
      ? Math.min(currentIndex + 1, items.length - 1)
      : Math.max(currentIndex - 1, 0);
    
    if (nextIndex === currentIndex) return;
    
    const nextItem = items[nextIndex];
    if (supportsViewTransitions()) {
      void startViewTransition(() => {
        setSelected(nextItem);
      });
    } else {
      setSelected(nextItem);
    }
  }, [selected, items]);

  // Phase 2.1: Keyboard navigation for modal
  useEffect(() => {
    if (!selected) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        navigateImage('next');
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        navigateImage('prev');
      } else if (e.key === 'Escape') {
        // A modal dialog handles Escape through onCancel; this covers browsers
        // (and tests) where it could not be opened as a modal.
        const dialog = dialogRef.current;
        let isModal = false;
        try {
          isModal = Boolean(dialog?.matches(':modal'));
        } catch {
          isModal = false;
        }
        if (!isModal) {
          e.preventDefault();
          closeModal();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selected, navigateImage, closeModal]);

  // Phase 2.2: Swipe gesture state
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const SWIPE_THRESHOLD = 50;

  const handleTouchStart = useCallback((e: ReactTouchEvent) => {
    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
    };
  }, []);

  const handleTouchEnd = useCallback((e: ReactTouchEvent) => {
    if (!touchStartRef.current) return;
    
    const deltaX = e.changedTouches[0].clientX - touchStartRef.current.x;
    const deltaY = e.changedTouches[0].clientY - touchStartRef.current.y;
    
    // Only trigger if horizontal swipe is dominant
    if (Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > SWIPE_THRESHOLD) {
      if (deltaX > 0) {
        navigateImage('prev'); // Swipe right = previous
      } else {
        navigateImage('next'); // Swipe left = next
      }
    }
    
    touchStartRef.current = null;
  }, [navigateImage]);

  // Current image index for navigation hints
  const currentIndex = useMemo(() => {
    if (!selected) return -1;
    return items.findIndex(item => item.id === selected.id || item.src === selected.src);
  }, [selected, items]);

  return (
    <div className="gallery-view">
      <div className="gallery-filters" role="tablist" aria-label="Gallery categories">
        {GALLERY_CATEGORIES.filter(category => category !== 'hero').map((category) => {
          const label = getCategoryLabel(category);
          const isActive = category === activeCategory;
          const count = itemsByCategory[category]?.length;
          return (
            <button
              key={category}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`gallery-filter ${isActive ? 'gallery-filter--active' : ''}`}
              onClick={() => fetchCategory(category)}
            >
              {label}
              {count !== undefined && (
                <span className="gallery-filter__count" aria-label={`${count} items`}>
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {error && <div className="gallery-error" role="alert">{error}</div>}

      {fallbackState.fallback && (
        <section className="gallery-warning">
          <output aria-live="polite">
            {fallbackState.usedBundledFallback
              ? "We're having trouble reaching our Cloudflare R2 storage container right now. These photos are from a backup set and might be a little out of date."
              : "We're having trouble reaching our Cloudflare R2 storage container right now. The gallery will repopulate once storage is back online."}
            {fallbackDetail ? ` ${fallbackDetail}` : ''}
          </output>
        </section>
      )}

      {/* Phase 2.4: key triggers re-mount animation on category change */}
      <Gallery
        key={activeCategory}
        items={items}
        loading={loading}
        onSelect={handleSelect}
        fallbackActive={fallbackState.usedBundledFallback}
      />

      {selected && (
        <dialog
          ref={dialogRef}
          className="gallery-modal"
          aria-label={selected.alt ?? 'Artwork preview'}
          onClick={(event) => {
            // A click on the backdrop (the dialog itself, not its content) closes it
            if (event.target === event.currentTarget) closeModal();
          }}
          onCancel={(event: SyntheticEvent<HTMLDialogElement>) => {
            event.preventDefault();
            closeModal();
          }}
          // Assign view-transition-name for modal container when supported
          {...(supportsViewTransitions() ? { style: { viewTransitionName: 'gallery-modal' } as any } : {})}
        >
          <div 
            className="gallery-modal__content"
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            <button className="gallery-modal__close" type="button" onClick={closeModal} aria-label="Close image preview">✕</button>
            
            {/* Navigation arrows (desktop) */}
            {currentIndex > 0 && (
              <button 
                className="gallery-modal__nav gallery-modal__nav--prev" 
                type="button" 
                onClick={() => navigateImage('prev')}
                aria-label="Previous image"
              >
                ‹
              </button>
            )}
            {currentIndex < items.length - 1 && (
              <button 
                className="gallery-modal__nav gallery-modal__nav--next" 
                type="button" 
                onClick={() => navigateImage('next')}
                aria-label="Next image"
              >
                ›
              </button>
            )}
            
            <div
              className="gallery-modal__image"
            >
              <SmartImage
                src={selected.src}
                alt={selected.alt ?? 'Tattoo artwork'}
                fill
                sizes="(min-width: 1024px) 70vw, 90vw"
                className="gallery-modal__img"
                onLoadingComplete={handleImageLoad}
                // Assign view-transition-name for expanded image when supported
                {...(supportsViewTransitions() ? { style: { viewTransitionName: 'gallery-img' } as any } : {})}
              />
            </div>
            <div className="gallery-modal__footer">
              {(selected.alt || (captionsEnabled && selected.caption)) && (
                <>
                  <p className="gallery-modal__title">{selected.alt || 'Untitled artwork'}</p>
                  {captionsEnabled && selected.caption && (
                    <p className="gallery-modal__caption">{selected.caption}</p>
                  )}
                </>
              )}
              {/* Navigation hint */}
              {items.length > 1 && (
                <p className="gallery-modal__nav-hint">
                  {currentIndex + 1} / {items.length}
                  <span className="gallery-modal__nav-hint-keys"> · ← → to navigate</span>
                  <span className="gallery-modal__nav-hint-touch"> · swipe to navigate</span>
                </p>
              )}
            </div>
          </div>
        </dialog>
      )}
    </div>
  );
}
