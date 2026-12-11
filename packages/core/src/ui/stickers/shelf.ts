// The user's own stickers, kept in this browser (spec: at most 40, newest first). Each is the
// sticker text `editor.saveSticker` gives; the editor checks it again when it is placed, so a
// damaged entry places nothing. Without storage (a sandboxed frame) nothing is kept.

import type { PreferenceStorage } from '../storage';

export const STICKER_SHELF_KEY = 'devella-stickers-v1';
/** How many stickers are kept; the oldest go first. */
export const STICKER_SHELF_MAX = 40;

export interface SavedSticker {
  id: string;
  data: string;
}

let made = 0;

export class StickerShelf {
  readonly #storage: PreferenceStorage | null;

  constructor(storage: PreferenceStorage | null) {
    this.#storage = storage;
  }

  /** Whether stickers can be kept here. */
  get available(): boolean {
    return this.#storage !== null;
  }

  /** The kept stickers, newest first. */
  list(): SavedSticker[] {
    let value: unknown;
    try {
      value = JSON.parse(this.#storage?.getItem(STICKER_SHELF_KEY) ?? '[]');
    } catch {
      return [];
    }
    if (!Array.isArray(value)) return [];
    return value.filter(
      (s): s is SavedSticker =>
        typeof s === 'object' &&
        s !== null &&
        typeof (s as SavedSticker).id === 'string' &&
        typeof (s as SavedSticker).data === 'string',
    );
  }

  /** Keeps sticker text `data` first. False when the browser would not keep it. */
  add(data: string): boolean {
    made += 1;
    const id = `st-${Date.now().toString(36)}-${made}`;
    return this.#write([{ id, data }, ...this.list()].slice(0, STICKER_SHELF_MAX));
  }

  /** Forgets sticker `id`. */
  remove(id: string): void {
    this.#write(this.list().filter((s) => s.id !== id));
  }

  #write(list: SavedSticker[]): boolean {
    if (!this.#storage) return false;
    try {
      this.#storage.setItem(STICKER_SHELF_KEY, JSON.stringify(list));
      return true;
    } catch {
      return false;
    }
  }
}
