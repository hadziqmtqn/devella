// The context menu of the built-in UI: it answers the editor's `contextmenu` event with a menu
// built from the registry, using only the public editor API.

import type { Editor } from '../../api';
import type { Translate } from '../../i18n';
import type { ExportRequest } from '../state';
import { addBuiltInSections } from './items';
import { ContextMenu } from './menu';
import type { Rect } from './placement';
import { MenuRegistry } from './registry';
import { openRename } from './rename';
import { isApple } from './shortcuts';

export { MENU_STYLE } from './style';

/**
 * Shows the context menu in `root` (the built-in UI's layer). `keepOut` gives the boxes of `root`
 * a menu must not cover (the watermark); `settings` opens the settings panel for a page or the
 * canvas (Page settings, Canvas settings); `exportDialog` opens the export dialog on a scope (the
 * export items). Returns a function that stops.
 */
export function mountContextMenu(
  root: HTMLElement,
  editor: Editor,
  t: Translate,
  keepOut?: () => Rect[],
  settings?: (from: 'page' | 'canvas', sheet?: string) => void,
  exportDialog?: (request: ExportRequest) => void,
  saveSticker?: (ids: readonly string[]) => void,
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
    keepOut,
    ...(settings ? { settings } : {}),
    ...(exportDialog ? { exportDialog } : {}),
    ...(saveSticker ? { saveSticker } : {}),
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
