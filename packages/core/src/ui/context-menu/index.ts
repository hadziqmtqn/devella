// The context menu of the built-in UI: it answers the editor's `contextmenu` event with a menu
// built from the registry, using only the public editor API.

import type { Editor } from '../../api';
import type { Translate } from '../../i18n';
import type { ArchiveActions } from '../archive';
import type { ExportRequest } from '../state';
import { addBuiltInSections } from './items';
import { ContextMenu } from './menu';
import type { Rect } from './placement';
import { MenuRegistry } from './registry';
import { openRename } from './rename';
import { isApple } from './shortcuts';

export { MENU_STYLE } from './style';

/** What the built-in UI's other parts let the menu do; each item that needs one is left out
 * without it. */
export interface ContextMenuHooks {
  /** The boxes of `root` a menu must not cover (the watermark). */
  keepOut?: () => Rect[];
  /** Opens the settings panel for a page or the canvas (Page settings, Canvas settings). */
  settings?: (from: 'page' | 'canvas', sheet?: string) => void;
  /** Opens the export dialog on a scope (the export items). */
  exportDialog?: (request: ExportRequest) => void;
  /** Keeps blocks as one of the user's own stickers (Save as sticker). */
  saveSticker?: (ids: readonly string[]) => void;
  /** Saves the document as a `.devella` file, or opens one (ui/archive/). */
  archive?: ArchiveActions;
}

/** Shows the context menu in `root` (the built-in UI's layer). Returns a function that stops. */
export function mountContextMenu(
  root: HTMLElement,
  editor: Editor,
  t: Translate,
  hooks: ContextMenuHooks = {},
): () => void {
  const registry = new MenuRegistry();
  addBuiltInSections(registry);
  const nav = root.ownerDocument.defaultView?.navigator;
  const mac = isApple(nav?.platform || nav?.userAgent);
  let closeRename: (() => void) | null = null;
  const menu = new ContextMenu({
    editor,
    t,
    mac,
    registry,
    root,
    ...hooks,
    rename: (id, at) => {
      closeRename?.();
      closeRename = openRename(root, editor, t, id, at, () => {
        closeRename = null;
      });
    },
  });
  const off = editor.on('contextmenu', (event) => {
    closeRename?.();
    menu.open(event);
  });
  return () => {
    off();
    menu.destroy();
    closeRename?.();
  };
}
