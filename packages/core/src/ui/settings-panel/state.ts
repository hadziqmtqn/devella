// Whether the settings panel is open, pinned, and showing a page or the canvas (spec, Antarmuka
// editor, "Panel gaya"): it opens from ⋯ or Ctrl/Cmd + \ and then follows the selection; it
// closes with the close button, or when the selection is cleared and nothing else is left to show.
// Pinned, it shows for every selection and the choice is kept in the browser (the prototype's
// key). Pure: no DOM, and storage is optional (core runs without one).

/** The storage key, shared by every editor on the page. */
export const PIN_KEY = 'devella-panel-pinned';

/** The part of `Storage` the pin uses. */
export interface PinStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** A page or the canvas, shown in the panel without a selection. */
export type PanelPlace = { kind: 'page'; sheet: string } | { kind: 'canvas' };

export class PanelState {
  readonly #storage: PinStorage | null;
  readonly #listeners = new Set<() => void>();
  #open = false;
  #pinned: boolean;
  #place: PanelPlace | null = null;

  constructor(storage: PinStorage | null) {
    this.#storage = storage;
    this.#pinned = read(storage) === '1';
  }

  /** Asked for (⋯, Ctrl/Cmd + \) and not closed since. */
  get open(): boolean {
    return this.#open;
  }

  get pinned(): boolean {
    return this.#pinned;
  }

  /** The page or canvas shown, until a selection or a press elsewhere replaces it. */
  get place(): PanelPlace | null {
    return this.#place;
  }

  /** ⋯ in the bubble or the strip: open for what they show. */
  request(): void {
    this.#set(() => {
      this.#open = true;
    });
  }

  /** Shows a page or the canvas directly; a selection made next opens it only when asked. */
  show(place: PanelPlace): void {
    this.#set(() => {
      this.#place = place;
    });
  }

  /** The close button (or Ctrl/Cmd + \ while shown): closes and unpins, as the prototype. */
  close(): void {
    this.#set(() => {
      this.#open = false;
      this.#place = null;
      if (this.#pinned) this.#savePin(false);
    });
  }

  /** The pin button. Unpinning leaves the panel open until there is nothing to show. */
  setPinned(pinned: boolean): void {
    this.#set(() => {
      this.#savePin(pinned);
      this.#open = true;
    });
  }

  /** The selection changed, or a press landed elsewhere: a page or the canvas gives way. */
  leavePlace(): void {
    if (!this.#place) return;
    this.#set(() => {
      this.#place = null;
    });
  }

  /** Nothing is left to show: an open (unpinned) panel closes, so the next selection doesn't. */
  nothingToShow(): void {
    if (!this.#open) return;
    this.#set(() => {
      this.#open = false;
    });
  }

  /** Calls `listener` after any change. */
  on(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  clear(): void {
    this.#listeners.clear();
  }

  #savePin(pinned: boolean): void {
    this.#pinned = pinned;
    try {
      this.#storage?.setItem(PIN_KEY, pinned ? '1' : '0');
    } catch {
      // Storage full or refused: the pin holds for this page only.
    }
  }

  #set(change: () => void): void {
    change();
    for (const listener of [...this.#listeners]) listener();
  }
}

function read(storage: PinStorage | null): string | null {
  try {
    return storage?.getItem(PIN_KEY) ?? null;
  } catch {
    return null;
  }
}
