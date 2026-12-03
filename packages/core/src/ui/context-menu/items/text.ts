// Text boxes and sticky notes: Edit text, and Convert to a text box, sticky note or to-do list.
// List, Format and Highlight come with #77 (after rich text, #20, and its shortcuts, #21).

import type { Element } from '../../../model';
import type { Frozen } from '../../../store';
import type { BlockKind } from '../../../text/convert';
import type { MenuContext, MenuItem } from '../model';
import { BANDS, type MenuSection } from '../registry';
import { SHORTCUTS } from '../shortcuts';
import { choices } from './common';

/** The one block of the menu, when one block is selected. */
export function single(context: MenuContext): Frozen<Element> | null {
  return context.elements.length === 1 ? (context.elements[0] as Frozen<Element>) : null;
}

/** Convert to: the kinds of block `el` can become, its own ticked. */
export function convertItem(context: MenuContext, el: Frozen<Element>, kind: BlockKind): MenuItem {
  const { editor, t } = context;
  return {
    id: 'convert',
    label: t('menu.convertTo'),
    disabled: el.locked,
    submenu: choices<BlockKind>(
      'convert',
      [
        { value: 'text', label: t('menu.kind.text') },
        { value: 'note', label: t('menu.kind.note') },
        { value: 'todo', label: t('menu.kind.todo') },
      ],
      kind,
      (to) => editor.convertBlock(el.id, to),
    ),
  };
}

export const textSections: readonly MenuSection[] = [
  {
    id: 'text',
    target: 'selection',
    band: BANDS.selection.kind,
    items: (context) => {
      const el = single(context);
      if (el?.type !== 'text' && el?.type !== 'note') return null;
      return [
        {
          id: 'edit-text',
          label: context.t('menu.editText'),
          shortcut: SHORTCUTS.edit,
          disabled: el.locked,
          run: () => context.editor.editText(el.id),
        },
        convertItem(context, el, el.type),
      ];
    },
  },
];
