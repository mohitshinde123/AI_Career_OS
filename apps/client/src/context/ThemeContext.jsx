import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import {
  THEME_LEGACY_STORAGE_KEY,
  THEME_META_COLORS,
  THEME_STORAGE_KEY,
  nextThemeValue,
  normalizeStoredTheme,
} from '../lib/theme-helpers.js';

const ThemeContext = createContext({
  theme: 'light',
  resolvedTheme: 'light',
  isDark: false,
  setTheme: () => {},
  toggleTheme: () => {},
});

function readInitialBrowserTheme() {
  if (typeof window === 'undefined') {
    return 'light';
  }
  try {
    const stored =
      normalizeStoredTheme(window.localStorage.getItem(THEME_LEGACY_STORAGE_KEY))
      || normalizeStoredTheme(window.localStorage.getItem(THEME_STORAGE_KEY));
    return stored || 'light';
  } catch {
    return 'light';
  }
}

function persistTheme(theme) {
  try {
    window.localStorage.setItem(THEME_LEGACY_STORAGE_KEY, theme);
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage quota or private browsing errors.
  }
}

function applyThemeToDocument(theme) {
  if (typeof document === 'undefined') return;
  const isDark = theme === 'dark';
  const root = document.documentElement;
  root.setAttribute('data-theme', theme);
  root.classList.toggle('dark', isDark);
  root.style.colorScheme = isDark ? 'dark' : 'light';

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', THEME_META_COLORS[theme] || THEME_META_COLORS.light);
  }
}

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(readInitialBrowserTheme);

  const setTheme = useCallback((nextValue) => {
    const normalized = normalizeStoredTheme(nextValue);
    if (!normalized) return;
    setThemeState(normalized);
    applyThemeToDocument(normalized);
    persistTheme(normalized);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((current) => {
      const next = nextThemeValue(current);
      applyThemeToDocument(next);
      persistTheme(next);
      return next;
    });
  }, []);

  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  const value = useMemo(
    () => ({
      theme,
      resolvedTheme: theme,
      isDark: theme === 'dark',
      setTheme,
      toggleTheme,
    }),
    [theme, setTheme, toggleTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}

export function ThemeToggle({ className = '', variant = 'default' }) {
  const { isDark, toggleTheme } = useTheme();

  const variantClasses =
    variant === 'public'
      ? 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
      : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      data-testid="theme-toggle"
      className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] border transition-colors duration-150 active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${variantClasses} ${className}`}
    >
      {isDark ? (
        <Sun className="h-[18px] w-[18px] text-[var(--color-accent)]" aria-hidden="true" />
      ) : (
        <Moon className="h-[18px] w-[18px] text-[var(--color-secondary)]" aria-hidden="true" />
      )}
    </button>
  );
}

export default ThemeContext;
