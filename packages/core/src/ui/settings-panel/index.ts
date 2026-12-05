// The full settings panel (spec, Antarmuka editor, "Panel gaya"): state (open, pinned, a page or
// the canvas), target (what it is for and its title), sections (what it holds per target, built
// from the bubble's and strip's entries), view (drawing), style, and panel (wiring to the editor).
// `ui: { settings: false }` leaves it out.

import type { PreferenceStorage } from '../storage';
import { type PanelHost, SettingsPanel } from './panel';

export { SETTINGS_STYLE } from './style';

/**
 * Puts the panel in `root` (the built-in UI's layer); it listens for ⋯, its key and presses on
 * `container` (the editor's). Returns a function that removes it.
 */
export function mountSettingsPanel(
  root: HTMLElement,
  container: HTMLElement,
  host: PanelHost,
  storage: PreferenceStorage | null,
): () => void {
  const panel = new SettingsPanel(root, container, host, storage);
  return () => panel.destroy();
}
