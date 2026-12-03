// Moving through a menu with the keyboard: up and down skip separators and disabled items and
// wrap around; Home and End; a typed letter goes to the next item starting with it. Pure.

import { isItem, type MenuEntry } from './model';

const usable = (entry: MenuEntry | undefined) => isItem(entry) && !entry.disabled;

/** The next usable index after `from` in direction `dir` (1 down, -1 up), wrapping; -1 if none. */
export function step(entries: readonly MenuEntry[], from: number, dir: 1 | -1): number {
  const n = entries.length;
  for (let i = 1; i <= n; i++) {
    const at = (((from + dir * i) % n) + n) % n;
    if (usable(entries[at])) return at;
  }
  return -1;
}

/** The first usable index, or -1. */
export function first(entries: readonly MenuEntry[]): number {
  return step(entries, -1, 1);
}

/** The last usable index, or -1. */
export function last(entries: readonly MenuEntry[]): number {
  return step(entries, entries.length, -1);
}

/** The next usable item after `from` whose label starts with `char`, wrapping; -1 if none. */
export function typeahead(entries: readonly MenuEntry[], from: number, char: string): number {
  const c = char.toLocaleLowerCase();
  const n = entries.length;
  for (let i = 1; i <= n; i++) {
    const at = (((from + i) % n) + n) % n;
    const entry = entries[at];
    if (usable(entry) && isItem(entry) && entry.label.toLocaleLowerCase().startsWith(c)) return at;
  }
  return -1;
}
