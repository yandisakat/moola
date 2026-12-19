import { useEffect } from 'react';
import type { Settings } from '../domain/types';

/** Applies the chosen theme; 'system' follows prefers-color-scheme (Dusk when dark). */
export function useTheme(theme: Settings['theme']) {
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', theme);
    // Keep the iOS status bar / browser chrome colour in step with the theme.
    const bg = getComputedStyle(root).getPropertyValue('--color-bg').trim();
    document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => {
      m.dataset.orig ??= m.content;
      m.content = theme === 'system' ? m.dataset.orig : bg;
    });
  }, [theme]);
}
