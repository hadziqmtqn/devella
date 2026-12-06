// The built-in UI's theme: tokens (tokens.ts), the user's stored choice (choice.ts), and here the
// wiring. The UI's root carries the editor's resolved theme as `data-theme`, so the tokens follow
// it, and the Theme control stores what the user picks before applying it. Public API only.

import type { Editor } from '../../api';
import type { ThemeSetting } from '../../theme';
import type { PreferenceStorage } from '../storage';
import { startingTheme, storeTheme } from './choice';

export { THEME_KEY } from './choice';
export { THEME_STYLE, UI_THEME } from './tokens';

/**
 * Applies the stored choice (unless the host set a theme, `hostTheme`) and keeps `root`'s
 * `data-theme` on the editor's resolved theme. Returns the function that stops it.
 */
export function mountTheme(
  root: HTMLElement,
  editor: Editor,
  hostTheme: unknown,
  storage: PreferenceStorage | null,
): () => void {
  const start = startingTheme(hostTheme, storage);
  if (start) editor.setTheme(start);
  const show = () => root.setAttribute('data-theme', editor.getResolvedTheme());
  show();
  return editor.on('themechange', show);
}

/** The user picked `theme` in the UI: remember it and apply it. */
export function chooseTheme(
  editor: Editor,
  storage: PreferenceStorage | null,
  theme: ThemeSetting,
): void {
  storeTheme(storage, theme);
  editor.setTheme(theme);
}
