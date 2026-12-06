// The theme the user picked in the built-in UI, kept in the browser, and when it applies. The
// host's `theme` option wins over it; without one, the stored choice applies, else `system`.
// Pure: storage is optional (core runs without one).

import { parseTheme, type ThemeSetting } from '../../theme';
import type { PreferenceStorage } from '../storage';

/** The storage key, shared by every editor on the page. */
export const THEME_KEY = 'devella-theme';

/** The stored choice, or null when there is none (or storage refuses). */
export function storedTheme(storage: PreferenceStorage | null): ThemeSetting | null {
  try {
    return parseTheme(storage?.getItem(THEME_KEY));
  } catch {
    return null;
  }
}

export function storeTheme(storage: PreferenceStorage | null, theme: ThemeSetting): void {
  try {
    storage?.setItem(THEME_KEY, theme);
  } catch {
    // Storage full or refused: the choice holds for this page only.
  }
}

/**
 * The theme the UI sets when it mounts: the stored choice, unless the host set one (`hostTheme`)
 * or nothing is stored. Null: leave the editor's theme as it is.
 */
export function startingTheme(
  hostTheme: unknown,
  storage: PreferenceStorage | null,
): ThemeSetting | null {
  if (hostTheme !== undefined) return null;
  return storedTheme(storage);
}
