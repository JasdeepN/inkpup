import { DEFAULT_THEME, THEMES, THEME_BOOT_SCRIPT, isThemeId, isThemePreviewHost } from './themes';

describe('themes', () => {
  it('has a default theme that exists', () => {
    expect(isThemeId(DEFAULT_THEME)).toBe(true);
    expect(THEMES.length).toBeGreaterThanOrEqual(3);
  });

  it('only shows the picker on dev and local hosts', () => {
    expect(isThemePreviewHost('dev.inkpup.ca')).toBe(true);
    expect(isThemePreviewHost('dev.admin.inkpup.ca')).toBe(true);
    expect(isThemePreviewHost('localhost')).toBe(true);
    expect(isThemePreviewHost('inkpup.ca')).toBe(false);
    expect(isThemePreviewHost('www.inkpup.ca')).toBe(false);
    expect(isThemePreviewHost('admin.inkpup.ca')).toBe(false);
  });

  it('rejects unknown theme ids', () => {
    expect(isThemeId('ink')).toBe(true);
    expect(isThemeId('<script>')).toBe(false);
    expect(isThemeId(undefined)).toBe(false);
  });

  it('boot script only accepts known ids', () => {
    for (const theme of THEMES) {
      expect(THEME_BOOT_SCRIPT).toContain(`"${theme.id}"`);
    }
    expect(THEME_BOOT_SCRIPT).toContain('indexOf(q)>-1');
  });
});
