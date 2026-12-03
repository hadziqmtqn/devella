// What a key does in an open menu, as a pure function of the level it was pressed in: arrows,
// Home and End move; Right opens a submenu and Left closes it; Enter and Space run the item; Esc
// closes a submenu, or the menu; Tab closes the menu; a letter jumps to an item.

import { isItem, type MenuEntry } from './model';
import { first, last, step, typeahead } from './navigation';

export type MenuKeyAction =
  /** Highlight item `index` (-1: none found). */
  | { type: 'move'; index: number }
  /** Open the highlighted item's submenu and go to its first item. */
  | { type: 'open' }
  /** Close this submenu and go back to the item that opened it. */
  | { type: 'back' }
  /** Close the whole menu. */
  | { type: 'close' }
  /** Run the highlighted item, or open its submenu. */
  | { type: 'choose' };

export interface MenuKey {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
}

/**
 * What `key` does in a menu level showing `entries`, with item `active` highlighted (-1: none),
 * `depth` levels deep (0: the menu itself). Null when it does nothing; the menu still keeps the
 * key from the editor.
 */
export function menuKey(
  key: MenuKey,
  entries: readonly MenuEntry[],
  active: number,
  depth: number,
): MenuKeyAction | null {
  const entry = entries[active];
  switch (key.key) {
    case 'ArrowDown':
      return { type: 'move', index: step(entries, active, 1) };
    case 'ArrowUp':
      return { type: 'move', index: active < 0 ? last(entries) : step(entries, active, -1) };
    case 'Home':
    case 'PageUp':
      return { type: 'move', index: first(entries) };
    case 'End':
    case 'PageDown':
      return { type: 'move', index: last(entries) };
    case 'ArrowRight':
      return isItem(entry) && entry.submenu && !entry.disabled ? { type: 'open' } : null;
    case 'ArrowLeft':
      return depth > 0 ? { type: 'back' } : null;
    case 'Escape':
      return depth > 0 ? { type: 'back' } : { type: 'close' };
    case 'Enter':
    case ' ':
      return active >= 0 ? { type: 'choose' } : null;
    case 'Tab':
      return { type: 'close' };
  }
  if (key.key.length !== 1 || key.ctrlKey || key.metaKey || key.altKey) return null;
  const found = typeahead(entries, active, key.key);
  return found >= 0 ? { type: 'move', index: found } : null;
}
