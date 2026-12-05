/**
 * Pure theme resolution helpers — decoupled from browser globals so Node unit tests
 * can run directly without jsdom.
 */

export const THEME_STORAGE_KEY = 'talentbridge-theme';
export const THEME_LEGACY_STORAGE_KEY = 'theme';

export const VALID_THEMES = Object.freeze(['light', 'dark']);

export const THEME_META_COLORS = Object.freeze({
  light: '#FAF9F5',
  dark: '#151C17',
});

export function normalizeStoredTheme(value) {
  if (value === 'light' || value === 'dark') {
    return value;
  }
  return null;
}

export function resolveThemePreference(storedValue, prefersDark = false) {
  const normalized = normalizeStoredTheme(storedValue);
  if (normalized) {
    return normalized;
  }
  return prefersDark ? 'dark' : 'light';
}

export function nextThemeValue(currentTheme) {
  return currentTheme === 'dark' ? 'light' : 'dark';
}
