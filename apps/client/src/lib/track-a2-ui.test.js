import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import {
  THEME_META_COLORS,
  THEME_STORAGE_KEY,
  VALID_THEMES,
  nextThemeValue,
  normalizeStoredTheme,
  resolveThemePreference,
} from './theme-helpers.js';
import {
  clerkDarkProviderAppearance,
  clerkProviderAppearance,
  getClerkProviderAppearance,
} from './clerk-appearance.js';
import {
  DESKTOP_DRAWER_VARIANTS,
  DRAWER_SLIDE_TRANSITION,
  OVERLAY_FADE_TRANSITION,
  PANEL_FADE_UP,
  SPRING_GENTLE,
  SPRING_SNAPPY,
  STAGGER_CONTAINER,
  STAGGER_ITEM,
  STEP_TRANSITION,
} from './motion-presets.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const globalCssPath = path.resolve(__dirname, '../styles/global.css');
const indexHtmlPath = path.resolve(__dirname, '../../index.html');

const FORBIDDEN_LAYOUT_ANIMATION_KEYS = new Set([
  'width',
  'height',
  'top',
  'left',
  'right',
  'bottom',
  'margin',
  'marginTop',
  'marginBottom',
  'padding',
  'paddingTop',
  'paddingBottom',
]);

function collectObjectKeys(obj, keys = new Set()) {
  if (!obj || typeof obj !== 'object') return keys;
  for (const [k, v] of Object.entries(obj)) {
    keys.add(k);
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      collectObjectKeys(v, keys);
    }
  }
  return keys;
}

test('theme helpers normalize stored themes and resolve light/dark deterministically', () => {
  assert.equal(THEME_STORAGE_KEY, 'talentbridge-theme');
  assert.deepEqual(VALID_THEMES, ['light', 'dark']);

  assert.equal(normalizeStoredTheme('dark'), 'dark');
  assert.equal(normalizeStoredTheme('light'), 'light');
  assert.equal(normalizeStoredTheme('unknown-value'), null);
  assert.equal(normalizeStoredTheme(null), null);

  assert.equal(resolveThemePreference('dark', false), 'dark');
  assert.equal(resolveThemePreference('light', true), 'light');
  assert.equal(resolveThemePreference(null, true), 'dark');
  assert.equal(resolveThemePreference(null, false), 'light');

  assert.equal(nextThemeValue('light'), 'dark');
  assert.equal(nextThemeValue('dark'), 'light');
  assert.ok(THEME_META_COLORS.light.startsWith('#'));
  assert.ok(THEME_META_COLORS.dark.startsWith('#'));
});

test('Clerk appearance helper returns distinct light and dark appearances without mutating frozen configs', () => {
  const light = getClerkProviderAppearance('light');
  const dark = getClerkProviderAppearance('dark');

  assert.equal(light, clerkProviderAppearance);
  assert.equal(dark, clerkDarkProviderAppearance);
  assert.notEqual(light.variables.colorBackground, dark.variables.colorBackground);
  assert.notEqual(light.variables.colorText, dark.variables.colorText);
  assert.equal(Object.isFrozen(dark), true);
  assert.equal(Object.isFrozen(dark.variables), true);
});

test('motion presets animate strictly GPU-composited properties (zero width/height/top/left)', () => {
  const allPresets = [
    SPRING_SNAPPY,
    SPRING_GENTLE,
    STEP_TRANSITION,
    DRAWER_SLIDE_TRANSITION,
    OVERLAY_FADE_TRANSITION,
    STAGGER_CONTAINER,
    STAGGER_ITEM,
    PANEL_FADE_UP,
    DESKTOP_DRAWER_VARIANTS,
  ];

  for (const preset of allPresets) {
    const keys = collectObjectKeys(preset);
    for (const forbidden of FORBIDDEN_LAYOUT_ANIMATION_KEYS) {
      assert.equal(
        keys.has(forbidden),
        false,
        `Motion preset must not animate layout property "${forbidden}"`,
      );
    }
  }
});

test('global.css defines Tailwind v4 @custom-variant dark, OKLCH tokens, and zero .cl-* overrides', () => {
  const css = readFileSync(globalCssPath, 'utf8');
  assert.match(css, /@custom-variant dark \(&:where\(\.dark, \.dark \*\)\);/);
  assert.match(css, /oklch\(/);
  assert.equal(/\.cl-/.test(css), false, 'global.css must never contain .cl-* Clerk CSS overrides');
});

test('index.html contains pre-paint zero-flash dark theme bootstrap script', () => {
  const html = readFileSync(indexHtmlPath, 'utf8');
  assert.match(html, /talentbridge-theme/);
  assert.match(html, /classList\.toggle\(['"]dark['"]/);
});
