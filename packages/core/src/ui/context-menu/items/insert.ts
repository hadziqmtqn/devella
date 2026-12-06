// Insert here: a text box, sticky note, to-do list, table or picture where the menu was opened,
// and on the empty canvas a new page too.

import type { InsertKind } from '../../../insert/api';
import type { MenuContext, MenuEntry, MenuItem } from '../model';
import { SEPARATOR } from '../model';

/** The Insert here item; `page` adds New page (on the empty canvas). */
export function insertHere(context: MenuContext, page: boolean): MenuItem {
  const { editor, t, event } = context;
  const at = event.world;
  const block = (kind: InsertKind, label: string): MenuItem => ({
    id: `insert-${kind}`,
    label,
    run: () => editor.addBlock(kind, at),
  });
  const submenu: MenuEntry[] = [
    block('text', t('menu.kind.text')),
    block('note', t('menu.kind.note')),
    block('todo', t('menu.kind.todo')),
    block('table', t('menu.kind.table')),
    {
      id: 'insert-image',
      label: t('menu.kind.image'),
      disabled: !editor.canInsertImages(),
      run: () => editor.pickImages({ at }),
    },
  ];
  if (page) {
    submenu.push(SEPARATOR, {
      id: 'insert-page',
      label: t('menu.kind.page'),
      // Its top-left corner where the menu was opened (in free layout).
      run: () => editor.addSheet({ x: at.x, y: at.y }),
    });
  }
  return { id: 'insert-here', label: t('menu.insertHere'), submenu };
}
