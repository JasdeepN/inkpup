/**
 * Site colour themes. Each theme is a set of CSS custom properties defined in
 * app/styles/_themes.scss under html[data-theme="<id>"].
 *
 * DEFAULT_THEME is what every visitor sees. On the dev site (and localhost)
 * a small picker lets the owner preview the others; a previewed choice is kept
 * in localStorage on that device only and never reaches the live site.
 */
export const THEMES = [
  { id: 'midnight', label: 'Midnight', description: 'Navy with a pink accent (the current look)' },
  { id: 'ink', label: 'Ink', description: 'Near-black with bone text and a red accent' },
  { id: 'forest', label: 'Forest', description: 'Deep green with cream text and a gold accent' },
] as const;

export type ThemeId = (typeof THEMES)[number]['id'];

export const DEFAULT_THEME: ThemeId = 'midnight';

export const THEME_STORAGE_KEY = 'inkpup-theme-preview';

export function isThemeId(value: unknown): value is ThemeId {
  return typeof value === 'string' && THEMES.some((theme) => theme.id === value);
}

/** Hosts where the theme picker is shown. The live site never shows it. */
export function isThemePreviewHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === 'localhost' || host === '127.0.0.1' || host.startsWith('dev.') || host.startsWith('dev-');
}

const themeIds = JSON.stringify(THEMES.map((theme) => theme.id));

/**
 * Runs in <head> before first paint so a previewed theme doesn't flash.
 * Accepts ?theme=<id> in the address, then falls back to the stored choice.
 */
export const THEME_BOOT_SCRIPT = `(function(){try{var h=location.hostname.toLowerCase();if(!(h==='localhost'||h==='127.0.0.1'||h.indexOf('dev.')===0||h.indexOf('dev-')===0))return;var ids=${themeIds};var q=new URLSearchParams(location.search).get('theme');var k='${THEME_STORAGE_KEY}';if(q&&ids.indexOf(q)>-1){localStorage.setItem(k,q);}var t=localStorage.getItem(k);if(t&&ids.indexOf(t)>-1){document.documentElement.setAttribute('data-theme',t);}}catch(e){}})();`;
