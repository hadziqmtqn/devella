// What the panel's colour rows remember in the browser (the prototype's keys): which rows are
// unfolded (`devella-colors-open`) and the colours used last on each row (`devella-recent-colors`,
// shared with the tool strip, one list per row). Edit mode for favourites lasts while the row is
// open, in memory only.

import type { PreferenceStorage } from '../../storage';
import { RecentColors } from '../../strip/recent';

export const OPEN_KEY = 'devella-colors-open';

const HEX = /^#[0-9a-f]{6}$/i;

export class PaletteMemory {
  readonly #storage: PreferenceStorage | null;
  readonly #recent: RecentColors;
  #open: Set<string> | null = null;
  #editing: string | null = null;

  constructor(storage: PreferenceStorage | null) {
    this.#storage = storage;
    this.#recent = new RecentColors(storage);
  }

  isOpen(row: string): boolean {
    return this.#openRows().has(row);
  }

  /** Unfolds or folds `row`; folding ends its Edit mode. */
  toggle(row: string): void {
    const rows = this.#openRows();
    if (rows.has(row)) {
      rows.delete(row);
      if (this.#editing === row) this.#editing = null;
    } else rows.add(row);
    try {
      this.#storage?.setItem(OPEN_KEY, JSON.stringify([...rows]));
    } catch {
      // Not allowed: it is remembered for this page only.
    }
  }

  isEditing(row: string): boolean {
    return this.#editing === row;
  }

  setEditing(row: string, on: boolean): void {
    this.#editing = on ? row : this.#editing === row ? null : this.#editing;
  }

  /**
   * The colours used last on `row`, newest first, at most three, without the row's `presets`
   * (older versions kept presets too).
   */
  recents(row: string, presets: readonly (string | null)[] = []): string[] {
    return this.#recent.get(list(row), presets);
  }

  /**
   * `color` was applied from `row`: unless it is one of the row's `presets`, it goes first in the
   * row's recent colours. A preset keeps its place, so the swatch tapped never jumps.
   */
  used(row: string, color: string | null, presets: readonly (string | null)[] = []): void {
    if (color !== null && HEX.test(color)) this.#recent.add(list(row), color, presets);
  }

  #openRows(): Set<string> {
    if (this.#open) return this.#open;
    let rows: string[] = [];
    try {
      const parsed: unknown = JSON.parse(this.#storage?.getItem(OPEN_KEY) ?? '[]');
      if (Array.isArray(parsed)) rows = parsed.filter((r): r is string => typeof r === 'string');
    } catch {
      rows = [];
    }
    this.#open = new Set(rows);
    return this.#open;
  }
}

// The strip's lists are named by tool; the panel's by row, apart from them.
const list = (row: string) => `panel:${row}`;
