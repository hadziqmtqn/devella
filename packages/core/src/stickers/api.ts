// Sticker commands on the editor: placing a built-in sticker, and the user's own stickers. Those
// are blocks and ink saved as text (the clipboard's format, checked like a paste when they come
// back); where they are kept is the host's choice (the built-in UI keeps them in this browser).

import { copyPayload, readPayload, writePayload } from '../clipboard/payload';
import type { Point } from '../model/geometry';
import type { Selection } from '../selection/selection';
import type { DocumentStore } from '../store';
import { isStickerName, STICKER_NAMES } from './art';
import { addSticker, placeSavedSticker } from './commands';
import { builtInPreview, savedPreview } from './preview';

export interface StickerCommands {
  /** The built-in stickers' names: star, heart, sparkle, check, flower, sun, cloud, smile,
   * arrow, bookmark, bolt, coffee. */
  getStickerNames(): string[];
  /**
   * Places built-in sticker `name`, 100 × 100, centred on world point `at` (default: the middle
   * of the screen), on the page there, and selects it, as one undo step. Returns its id, or null
   * for an unknown name.
   */
  addSticker(name: string, at?: Point): string | null;
  /**
   * Elements (default: the selection), with the rest of their groups, as sticker text to keep
   * and place later with `addSavedSticker`. Null when there are none.
   */
  saveSticker(ids?: Iterable<string>): string | null;
  /**
   * Places a sticker kept from `saveSticker`, centred on world point `at` (default: the middle of
   * the screen), as a new group, and selects it, as one undo step. Returns the new ids; empty when
   * `data` is not sticker text this version can read.
   */
  addSavedSticker(data: string, at?: Point): string[];
  /**
   * A sticker drawn on its own as an SVG string, for a picker: built-in sticker `source` by name,
   * or sticker text from `saveSticker`. Null when it is neither.
   */
  getStickerPreview(source: string): string | null;
}

export interface StickerHost {
  readonly store: DocumentStore;
  readonly selection: Selection;
  /** The middle of the screen, in world coordinates. */
  center(): Point;
  /** Ends typing, keeping the text. */
  commit(): void;
  /** Picks the select tool, so what was placed can be moved at once. */
  selectTool(): void;
}

const isPoint = (p: Point | undefined): p is Point =>
  p !== undefined && Number.isFinite(p.x) && Number.isFinite(p.y);

export function createStickerCommands(host: StickerHost): StickerCommands {
  const { store, selection } = host;
  const select = (ids: string[]) => {
    if (ids.length === 0) return;
    host.selectTool();
    selection.set(ids, store.document);
  };
  return {
    getStickerNames: () => [...STICKER_NAMES],
    addSticker(name, at) {
      if (!isStickerName(name)) return null;
      host.commit();
      const point = isPoint(at) ? { x: at.x, y: at.y } : host.center();
      let id = '';
      store.change(
        (draft) => {
          id = addSticker(draft, name, point);
        },
        { origin: 'api' },
      );
      select([id]);
      return id;
    },
    saveSticker(ids) {
      host.commit();
      const payload = copyPayload(store.document, ids ?? selection.ids);
      return payload && writePayload(payload);
    },
    addSavedSticker(data, at) {
      const payload = readPayload(data);
      if (!payload) return [];
      host.commit();
      const point = isPoint(at) ? { x: at.x, y: at.y } : host.center();
      let ids: string[] = [];
      store.change(
        (draft) => {
          ids = placeSavedSticker(draft, payload, point);
        },
        { origin: 'api' },
      );
      select(ids);
      return ids;
    },
    getStickerPreview(source) {
      if (isStickerName(source)) return builtInPreview(source);
      const payload = readPayload(source);
      return payload && savedPreview(payload);
    },
  };
}
