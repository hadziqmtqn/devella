// The editor's favourite-colour commands. The list lives in the document, so each change is one
// store change: one undo step, saved with the file.

import { favoriteColor, withFavorite, withoutFavorite } from '../color';
import type { DocumentStore } from '../store';

export interface FavoriteColorCommands {
  /** The saved favourite colours, `#rrggbb` in lower case, the oldest first. */
  getFavoriteColors(): readonly string[];
  /**
   * Saves `color` (a six-digit hex) as a favourite, last in the list; with 24 already, the oldest
   * goes. `added` is false when it was a favourite already (it moves to the end) or not a hex.
   */
  addFavoriteColor(color: string): { added: boolean; color: string | null };
  /** Removes a favourite. False when it was not one. */
  removeFavoriteColor(color: string): boolean;
}

export function createFavoriteColorCommands(store: DocumentStore): FavoriteColorCommands {
  const list = () => store.document.favColors ?? [];
  return {
    getFavoriteColors: list,
    addFavoriteColor(input) {
      const color = favoriteColor(input);
      if (!color) return { added: false, color: null };
      const had = list().includes(color);
      store.change((draft) => {
        draft.set('favColors', withFavorite(draft.document.favColors ?? [], color));
      });
      return { added: !had, color };
    },
    removeFavoriteColor(input) {
      const color = favoriteColor(input);
      if (!color || !list().includes(color)) return false;
      store.change((draft) => {
        draft.set('favColors', withoutFavorite(draft.document.favColors ?? [], color));
      });
      return true;
    },
  };
}
