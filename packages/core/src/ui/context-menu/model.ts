// What a context menu is made of: items (with an optional shortcut, check, colour swatch or
// submenu) and separators, and what the item lists are built from.

import type { Editor } from '../../api';
import type { ContextMenuEvent } from '../../context/target';
import type { Translate } from '../../i18n';
import type { Document, Element, Sheet } from '../../model';
import type { Shortcut } from '../../shortcuts/editing';
import type { Frozen } from '../../store';
import type { ArchiveActions } from '../archive';
import type { UiIconName } from '../bubble/icons';
import type { ExportRequest } from '../state';

/** A keyboard shortcut shown next to an item (shortcuts/editing.ts). */
export type { Shortcut };

export interface MenuItem {
  /** Stable id, set as `data-item` on the item. */
  id: string;
  label: string;
  shortcut?: Shortcut;
  /** Shown in red: it deletes. */
  danger?: boolean;
  /** A toggle (`checkbox`) or one choice of several (`radio`), ticked when `checked`. */
  check?: 'checkbox' | 'radio';
  checked?: boolean;
  disabled?: boolean;
  /** A colour swatch before the label. */
  swatch?: string;
  /** An icon before the label, for an action; never drawn on a `check` or `swatch` item. */
  icon?: UiIconName;
  /** Opens this submenu instead of running. */
  submenu?: MenuEntry[];
  run?(): void;
}

export const SEPARATOR = 'separator';
export type MenuEntry = MenuItem | typeof SEPARATOR;

/** What the item lists are built from when a menu opens. */
export interface MenuContext {
  readonly editor: Editor;
  readonly t: Translate;
  readonly event: ContextMenuEvent;
  readonly doc: Frozen<Document>;
  /** For a selection: the selected elements, in document order. Otherwise empty. */
  readonly elements: readonly Frozen<Element>[];
  /** For a selection: the block under the pointer. */
  readonly element: Frozen<Element> | null;
  /** For a page: the page. */
  readonly sheet: Frozen<Sheet> | null;
  /** Opens the field that renames page `id`. */
  rename(id: string): void;
  /** Opens the settings panel for a page or the canvas; absent without the panel. */
  settings?(from: 'page' | 'canvas', sheet?: string): void;
  /** Opens the export dialog on a scope; absent without the dialog. */
  exportDialog?(request: ExportRequest): void;
  /** Keeps blocks `ids` as one of the user's own stickers; absent without a sticker shelf. */
  saveSticker?(ids: readonly string[]): void;
  /** Saves the document as a `.devella` file, or opens one; absent in a host without downloads. */
  archive?: ArchiveActions;
  /** Shows a short message (the toast); absent without one. */
  notify?(text: string): void;
  /** Shortcuts as on a Mac (⌘Z) or elsewhere (Ctrl+Z), for messages; default false. */
  mac?: boolean;
}

/** Whether `entry` is an item (not a separator). */
export function isItem(entry: MenuEntry | undefined): entry is MenuItem {
  return typeof entry === 'object' && entry !== null;
}
