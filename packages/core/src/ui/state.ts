// What the parts of the built-in UI tell each other: whether a toolbar menu is open (the bubble
// and the strip hide meanwhile and come back as soon as it closes), and the ⋯ button's request
// for the full settings panel.

/** The event ⋯ fires on the editor's container. The settings panel (#25) opens from it. */
export const SETTINGS_EVENT = 'devella-settings';

export interface SettingsRequest {
  /** Which ⋯ asked: the bubble's (the selection) or the strip's (the tool). */
  from: 'bubble' | 'strip';
}

export class UiState {
  readonly #container: HTMLElement;
  readonly #listeners = new Set<() => void>();
  #menuOpen = false;

  constructor(container: HTMLElement) {
    this.#container = container;
  }

  get menuOpen(): boolean {
    return this.#menuOpen;
  }

  setMenuOpen(open: boolean): void {
    if (open === this.#menuOpen) return;
    this.#menuOpen = open;
    for (const listener of [...this.#listeners]) listener();
  }

  /** Calls `listener` when a toolbar menu opens or closes. */
  on(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** ⋯: asks for the full settings panel, as a bubbling `devella-settings` event. */
  openSettings(from: SettingsRequest['from']): void {
    const win = this.#container.ownerDocument.defaultView;
    if (!win?.CustomEvent) return;
    const detail: SettingsRequest = { from };
    this.#container.dispatchEvent(
      new win.CustomEvent(SETTINGS_EVENT, { detail, bubbles: true, composed: true }),
    );
  }

  clear(): void {
    this.#listeners.clear();
  }
}
