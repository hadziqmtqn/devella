// Insert here: a text box, sticky note, to-do list, table or picture where the menu was opened,
// and on the empty canvas a new page too.

import type { InsertKind } from '../../../insert/api';
import type { UiIconName } from '../../bubble/icons';
import type { MenuContext, MenuEntry, MenuItem } from '../model';
import { SEPARATOR } from '../model';

const BLOCK_ICONS: Readonly<Record<InsertKind, UiIconName>> = {
  text: 'text',
  note: 'note',
  todo: 'todo',
  table: 'table',
};

/** The Insert here item; `page` adds New page (on the empty canvas). */
export function insertHere(context: MenuContext, page: boolean): MenuItem {
  const { editor, t, event } = context;
  const at = event.world;
  const block = (kind: InsertKind, label: string): MenuItem => ({
    id: `insert-${kind}`,
    label,
    icon: BLOCK_ICONS[kind],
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
      icon: 'image',
      disabled: !editor.canInsertImages(),
      run: () => editor.pickImages({ at }),
    },
  ];
  if (page) {
    submenu.push(SEPARATOR, {
      id: 'insert-page',
      label: t('menu.kind.page'),
      icon: 'page-add',
      // Its top-left corner where the menu was opened (in free layout).
      run: () => editor.addSheet({ x: at.x, y: at.y }),
    });
  }
  return { id: 'insert-here', label: t('menu.insertHere'), icon: 'insert', submenu };
}
