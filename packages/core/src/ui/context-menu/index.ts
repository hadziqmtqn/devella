// The context menu of the built-in UI: it answers the editor's `contextmenu` event with a menu
// built from the registry, using only the public editor API. Page names and the Pages panel open
// the page menu through `openPage` (requests.ts listens on them).

import type { Editor } from '../../api';
import type { Translate } from '../../i18n';
import { sheetBox } from '../../pages';
import type { ArchiveActions } from '../archive';
import type { ExportRequest } from '../state';
import { addBuiltInSections } from './items';
import { ContextMenu } from './menu';
import type { Rect } from './placement';
import { MenuRegistry } from './registry';
import { openRename } from './rename';
import type { PageMenuOpener } from './requests';
import { isApple } from './shortcuts';

export { bindMenuRequests, type PageMenuOpener } from './requests';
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
  /** Shows a short message (the toast): Delete page says how to undo it. */
  notify?: (text: string) => void;
}

export interface MountedContextMenu {
  /** Opens the menu of page `sheet` from a page name or the Pages panel. */
  openPage: PageMenuOpener;
  destroy(): void;
}

/** Shows the context menu in `root` (the built-in UI's layer). Returns a function that stops. */
export function mountContextMenu(
  root: HTMLElement,
  editor: Editor,
  t: Translate,
  hooks: ContextMenuHooks = {},
): MountedContextMenu {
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
  const openPage: PageMenuOpener = (id, client, source) => {
    const doc = editor.getDocument();
    const sheet = doc.sheets.find((s) => s.id === id);
    if (!sheet) return;
    closeRename?.();
    // As on an empty spot of the canvas: the selection goes (and with it, typing ends).
    if (editor.getSelection().length > 0) editor.setSelection([]);
    const rect = root.getBoundingClientRect();
    // Insert here puts blocks in the middle of the page.
    const box = sheetBox(doc, sheet);
    menu.open({
      screen: { x: client.x - rect.left, y: client.y - rect.top },
      world: { x: box.x + box.width / 2, y: box.y + box.height / 2 },
      target: { kind: 'page', sheet: id },
      source,
    });
  };
  return {
    openPage,
    destroy() {
      off();
      menu.destroy();
      closeRename?.();
    },
  };
}
