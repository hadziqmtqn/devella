// The editor's theme at runtime: holds the setting, follows the system's light or dark mode while
// it is `system`, and puts the resolved theme on the canvas as `data-theme`. The desk's stylesheet
// (render/desk.ts) colours the canvas from that attribute, and automatic ink and the watermark
// read the tone back from there (render/theme.ts), so they follow it with no other wiring. The
// built-in UI follows the `themechange` event.

import type { Tone } from '../color';
import { checkTheme, resolveTheme, type ThemeSetting } from './setting';

export interface ThemeChangeEvent {
  /** The setting: `system`, `light` or `dark`. */
  theme: ThemeSetting;
  /** What it resolves to now. */
  resolved: Tone;
}

export interface ThemeCommands {
  /** The theme setting: `system` (the default), `light` or `dark`. */
  getTheme(): ThemeSetting;
  /**
   * Sets the theme of the canvas and the built-in UI. `system` follows the system's light or dark
   * mode as it changes; `auto` is read as `system`. Not saved with the document, and not an undo
   * step.
   */
  setTheme(theme: ThemeSetting | 'auto'): void;
  /** What the theme resolves to now: `light` or `dark`. */
  getResolvedTheme(): Tone;
}

export class ThemeController {
  readonly #svg: SVGSVGElement;
  readonly #listeners = new Set<(event: ThemeChangeEvent) => void>();
  readonly #scheme: MediaQueryList | null;
  readonly #onScheme = () => this.#apply(false);
  #setting: ThemeSetting;
  #resolved: Tone;

  constructor(svg: SVGSVGElement, setting: ThemeSetting | 'auto' | undefined) {
    this.#svg = svg;
    this.#setting = checkTheme(setting ?? 'system');
    const win = svg.ownerDocument.defaultView;
    this.#scheme = win?.matchMedia?.('(prefers-color-scheme: dark)') ?? null;
    this.#scheme?.addEventListener?.('change', this.#onScheme);
    this.#resolved = this.#resolve();
    svg.setAttribute('data-theme', this.#resolved);
  }

  get commands(): ThemeCommands {
    return {
      getTheme: () => this.#setting,
      setTheme: (theme) => {
        const setting = checkTheme(theme);
        if (setting === this.#setting) return;
        this.#setting = setting;
        this.#apply(true);
      },
      getResolvedTheme: () => this.#resolved,
    };
  }

  on(listener: (event: ThemeChangeEvent) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  destroy(): void {
    this.#scheme?.removeEventListener?.('change', this.#onScheme);
    this.#listeners.clear();
  }

  #resolve(): Tone {
    return resolveTheme(this.#setting, this.#scheme?.matches === true);
  }

  // `settingChanged`: listeners hear of a new setting even when it resolves the same.
  #apply(settingChanged: boolean): void {
    const resolved = this.#resolve();
    if (resolved === this.#resolved && !settingChanged) return;
    this.#resolved = resolved;
    this.#svg.setAttribute('data-theme', resolved);
    const event = { theme: this.#setting, resolved };
    for (const listener of [...this.#listeners]) listener(event);
  }
}
