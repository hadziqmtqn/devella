// What Insert+ offers: its menu's items and its button's tooltip. To-do list, table and washi tape
// are tools to draw with; Image opens the file picker, Stickers the sticker picker and Library its
// panel. A host that turns the Library off (`ui: { library: false }`) gets no Library item and no
// mention of it. Uses only the public editor API.

import type { Editor } from '../../api';
import type { Translate } from '../../i18n';
import type { ToolMenuItem } from './menu';
import type { InsertItem, InsertSlot } from './model';

export interface InsertHost {
  editor: Editor;
  t: Translate;
  /** Picks a tool of the editor. */
  pick: (tool: string) => void;
  /** Opens the sticker picker; without it, Stickers is disabled. */
  stickers: (() => void) | undefined;
  /** Opens or closes the Library panel; without it, Library is left out. */
  library: (() => void) | undefined;
}

/** The Insert button's tooltip, which names what its menu holds. */
export function insertTip(t: Translate, library: boolean): string {
  return library ? t('toolbar.insertTip') : t('toolbar.insertTipNoLibrary');
}

/** The items of the Insert menu. */
export function insertItems(slot: InsertSlot, host: InsertHost): ToolMenuItem[] {
  const { editor, t, pick, stickers, library } = host;
  const ready = (id: InsertItem['id']) => {
    if (id === 'image') return editor.canInsertImages();
    if (id === 'sticker') return stickers !== undefined;
    return id === 'library' || editor.hasTool(id);
  };
  const items = library ? slot.items : slot.items.filter((item) => item.id !== 'library');
  return items.map(({ id, label, icon, key }) => ({
    id,
    label: t(label),
    icon,
    key,
    disabled: !ready(id),
    note: t('toolbar.soon'),
    run: () => {
      if (!ready(id)) return;
      if (id === 'sticker') {
        stickers?.();
        return;
      }
      if (id === 'library') {
        library?.();
        return;
      }
      if (id === 'image') editor.pickImages();
      else pick(id);
      editor.focus();
    },
  }));
}
