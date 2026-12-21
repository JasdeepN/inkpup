'use client';

import { useEffect, useState } from 'react';
import { THEMES, THEME_STORAGE_KEY, DEFAULT_THEME, isThemeId, isThemePreviewHost, type ThemeId } from '../lib/themes';

/**
 * Small floating picker for trying the site's colour themes.
 * Only renders on the dev site and localhost; visitors to the live site never see it.
 */
export default function ThemePreview() {
  const [enabled, setEnabled] = useState(false);
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState<ThemeId>(DEFAULT_THEME);

  useEffect(() => {
    if (!isThemePreviewHost(window.location.hostname)) return;
    setEnabled(true);
    const active = document.documentElement.getAttribute('data-theme');
    if (isThemeId(active)) setCurrent(active);
  }, []);

  if (!enabled) return null;

  const choose = (id: ThemeId) => {
    document.documentElement.setAttribute('data-theme', id);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, id);
    } catch {
      // Storage can be blocked; the choice still applies until the page reloads
    }
    setCurrent(id);
  };

  return (
    <div className="theme-preview" data-testid="theme-preview">
      {open && (
        <div className="theme-preview__panel" role="group" aria-label="Preview a colour theme">
          <p className="theme-preview__heading">Theme preview (dev only)</p>
          {THEMES.map((theme) => (
            <button
              key={theme.id}
              type="button"
              className={`theme-preview__option ${current === theme.id ? 'is-active' : ''}`}
              aria-pressed={current === theme.id}
              onClick={() => choose(theme.id)}
            >
              <span className={`theme-preview__swatch theme-preview__swatch--${theme.id}`} aria-hidden="true" />
              <span>
                <strong>{theme.label}</strong>
                <span className="theme-preview__desc">{theme.description}</span>
              </span>
            </button>
          ))}
        </div>
      )}
      <button
        type="button"
        className="theme-preview__toggle"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        🎨 Theme
      </button>
    </div>
  );
}
