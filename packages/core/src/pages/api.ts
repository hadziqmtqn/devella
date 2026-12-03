// The editor's page commands. Each is one store change, so one undo step.

import type { Translate } from '../i18n';
import type { CanvasTemplate } from '../model';
import type { DocumentStore } from '../store';
import {
  type AddSheetOptions,
  addSheet,
  duplicateSheet,
  type PaperChange,
  removeSheet,
  renameSheet,
  reorderSheet,
  setCanvas,
  setLayoutMode,
  setSheetPaper,
  setSheetSize,
} from './commands';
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
  /** Moves a page to `index` (0 is first) in page order. */
  reorderSheet(id: string, index: number): boolean;
  setSheetSize(id: string, change: { size?: PaperSizeInput; orientation?: Orientation }): boolean;
  setSheetPaper(id: string, change: PaperChange): boolean;
  /** Canvas background template and colour; `color: null` follows the theme. */
  setCanvas(change: { color?: string | null; template?: CanvasTemplate }): boolean;
  setLayoutMode(mode: LayoutMode): boolean;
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
    renameSheet: (id, name) => store.change((draft) => renameSheet(draft, id, name)),
    removeSheet: (id) => store.change((draft) => removeSheet(draft, id)),
    reorderSheet: (id, index) => store.change((draft) => reorderSheet(draft, id, index)),
    setSheetSize: (id, change) => store.change((draft) => setSheetSize(draft, id, change)),
    setSheetPaper: (id, change) => store.change((draft) => setSheetPaper(draft, id, change)),
    setCanvas: (change) => store.change((draft) => setCanvas(draft, change)),
    setLayoutMode: (mode) => store.change((draft) => setLayoutMode(draft, mode)),
  };
}
