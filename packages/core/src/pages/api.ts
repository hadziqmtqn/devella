// The editor's page commands. Each is one store change, so one undo step.

import type { Translate } from '../i18n';
import type { CanvasTemplate } from '../model';
import type { DocumentStore } from '../store';
import { type GestureOptions, gestureChange } from '../store/gesture';
import {
  type AddSheetOptions,
  addSheet,
  duplicateSheet,
  moveSheet,
  type PaperChange,
  removeSheet,
  renameSheet,
  reorderSheet,
  setCanvas,
  setLayoutMode,
  setSheetPaper,
  setSheetSize,
  setTitle,
} from './commands';
import { addCover, type CoverChange, setSheetCover } from './cover';
import type { LayoutMode } from './layout';
import type { Orientation, PaperSizeInput } from './paper';

/** The page methods of the editor. Each call that changes something is one undo step. */
export interface PageCommands {
  /** Adds a page after the last one and returns its id. */
  addSheet(options?: AddSheetOptions): string;
  /**
   * Copies a page and its blocks as a new last page named "<name> copy" (in free layout, right of
   * the last page's row). Returns the new page's id, or null when there is no such page.
   */
  duplicateSheet(id: string): string | null;
  /** Renames a page. Spaces around the name are dropped; an empty name is ignored (false). */
  renameSheet(id: string, name: string): boolean;
  /** Removes a page and the blocks on it. */
  removeSheet(id: string): boolean;
  /**
   * Adds a cover as the first page, named "Cover", the size of the first page. Returns its id, or
   * null when the document has a cover already. A cover stays the first page.
   */
  addCover(): string | null;
  /**
   * Moves page `id`, with the blocks on it, so its top-left corner is at `to` (world units). Free
   * layout only: false in notebook layout or when it is already there. Moves of one drag passed
   * the same `gesture` are one undo step.
   */
  moveSheet(id: string, to: { x: number; y: number }, options?: GestureOptions): boolean;
  /** Moves a page to `index` (0 is first) in page order. A cover stays first. */
  reorderSheet(id: string, index: number): boolean;
  setSheetSize(id: string, change: { size?: PaperSizeInput; orientation?: Orientation }): boolean;
  /** Paper template, colour, lines and texture (`texture: null` for smooth paper). */
  setSheetPaper(id: string, change: PaperChange): boolean;
  /** A cover's colour and pattern. False when the page is not a cover. */
  setSheetCover(id: string, change: CoverChange): boolean;
  /** Canvas background template and colour; `color: null` follows the theme. */
  setCanvas(change: { color?: string | null; template?: CanvasTemplate }): boolean;
  setLayoutMode(mode: LayoutMode): boolean;
  /**
   * Renames the document, as one undo step. Spaces around `title` are dropped and it is cut to 200
   * characters; false for an empty title or the same one.
   */
  setTitle(title: string): boolean;
}

export function createPageCommands(store: DocumentStore, t: Translate): PageCommands {
  return {
    addSheet(options = {}) {
      let id = '';
      store.change((draft) => {
        const name = options.name ?? t('page.name', { number: draft.document.sheets.length + 1 });
        id = addSheet(draft, { ...options, name });
      });
      return id;
    },
    duplicateSheet(id) {
      let copy: string | null = null;
      store.change((draft) => {
        const sheet = draft.sheet(id);
        if (sheet) copy = duplicateSheet(draft, id, t('page.copyName', { name: sheet.name }));
      });
      return copy;
    },
    addCover() {
      let id: string | null = null;
      store.change((draft) => {
        id = addCover(draft, t('page.coverName'));
      });
      return id;
    },
    renameSheet: (id, name) => store.change((draft) => renameSheet(draft, id, name)),
    removeSheet: (id) => store.change((draft) => removeSheet(draft, id)),
    moveSheet: (id, to, options) =>
      store.change((draft) => void moveSheet(draft, id, to), gestureChange(options)),
    reorderSheet: (id, index) => store.change((draft) => reorderSheet(draft, id, index)),
    setSheetSize: (id, change) => store.change((draft) => setSheetSize(draft, id, change)),
    setSheetPaper: (id, change) => store.change((draft) => setSheetPaper(draft, id, change)),
    setSheetCover: (id, change) => store.change((draft) => setSheetCover(draft, id, change)),
    setCanvas: (change) => store.change((draft) => setCanvas(draft, change)),
    setLayoutMode: (mode) => store.change((draft) => setLayoutMode(draft, mode)),
    setTitle: (title) => store.change((draft) => void setTitle(draft, title)),
  };
}
