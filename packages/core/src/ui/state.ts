// What the parts of the built-in UI tell each other: whether a toolbar menu is open (the bubble
// and the strip hide meanwhile and come back as soon as it closes), the ⋯ button's request for
// the full settings panel, the panel's request for the link box, and short messages (ui/toast/).

import type { ExportScope } from '../export/scope';

/** The event ⋯ fires on the editor's container. The settings panel (#25) opens from it. */
export const SETTINGS_EVENT = 'devella-settings';

export interface SettingsRequest {
  /**
   * Who asked: the bubble's ⋯ (the selection), the strip's ⋯ (the tool), or the context menu's
   * Page settings (the page `sheet`) or Canvas settings.
   */
  from: 'bubble' | 'strip' | 'page' | 'canvas';
  /** With `from: 'page'`: the page's id. */
  sheet?: string;
}

/**
 * The event that opens the export dialog, fired on the editor's container. The Export button and
 * Ctrl/Cmd + Shift + E open it themselves; the context menu, or a host, fires this with a scope.
 */
export const EXPORT_EVENT = 'devella-export';

export interface ExportRequest {
  /** The scope to start with. Default: the selection, else the page most in view. */
  scope?: ExportScope;
  /** With `scope: 'page'`: the page's id. */
  sheet?: string;
}

export class UiState {
  readonly #container: HTMLElement;
  readonly #listeners = new Set<() => void>();
  readonly #linkListeners = new Set<() => void>();
  readonly #notifyListeners = new Set<(text: string) => void>();
  readonly #pagesListeners = new Set<() => void>();
  readonly #pageListeners = new Set<(sheet: string | null) => void>();
  #shownPage: string | null = null;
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
  openSettings(from: SettingsRequest['from'], sheet?: string): void {
    const win = this.#container.ownerDocument.defaultView;
    if (!win?.CustomEvent) return;
    const detail: SettingsRequest = sheet === undefined ? { from } : { from, sheet };
    this.#container.dispatchEvent(
      new win.CustomEvent(SETTINGS_EVENT, { detail, bubbles: true, composed: true }),
    );
  }

  /** Asks for the export dialog, as a bubbling `devella-export` event (ui/export-dialog/). */
  openExport(request: ExportRequest = {}): void {
    const win = this.#container.ownerDocument.defaultView;
    if (!win?.CustomEvent) return;
    this.#container.dispatchEvent(
      new win.CustomEvent(EXPORT_EVENT, { detail: request, bubbles: true, composed: true }),
    );
  }

  /** The settings panel's Link: asks the bubble showing the selection to open its link box. */
  requestLink(): void {
    for (const listener of [...this.#linkListeners]) listener();
  }

  /** Calls `listener` when the link box is asked for. */
  onLink(listener: () => void): () => void {
    this.#linkListeners.add(listener);
    return () => this.#linkListeners.delete(listener);
  }

  /** Shows a short message (ui/toast/), such as "Saved to favorites". */
  notify(text: string): void {
    for (const listener of [...this.#notifyListeners]) listener(text);
  }

  /** Calls `listener` with each message asked for. */
  onNotify(listener: (text: string) => void): () => void {
    this.#notifyListeners.add(listener);
    return () => this.#notifyListeners.delete(listener);
  }

  /** The page the settings panel shows (the page name above it turns blue), or null. */
  get shownPage(): string | null {
    return this.#shownPage;
  }

  /** The settings panel: it now shows page `sheet` (null: no page). */
  showPage(sheet: string | null): void {
    if (sheet === this.#shownPage) return;
    this.#shownPage = sheet;
    for (const listener of [...this.#pageListeners]) listener(sheet);
  }

  /** Calls `listener` when the page the settings panel shows changes. */
  onShownPage(listener: (sheet: string | null) => void): () => void {
    this.#pageListeners.add(listener);
    return () => this.#pageListeners.delete(listener);
  }

  /** The page indicator: asks the Pages panel to open or close. */
  togglePages(): void {
    for (const listener of [...this.#pagesListeners]) listener();
  }

  /** Calls `listener` when the Pages panel is asked to open or close. */
  onTogglePages(listener: () => void): () => void {
    this.#pagesListeners.add(listener);
    return () => this.#pagesListeners.delete(listener);
  }

  clear(): void {
    this.#listeners.clear();
    this.#linkListeners.clear();
    this.#notifyListeners.clear();
    this.#pagesListeners.clear();
    this.#pageListeners.clear();
  }
}
