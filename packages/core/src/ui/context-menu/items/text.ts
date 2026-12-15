// Text boxes and sticky notes: Edit text; List, Format and Highlight (text-format.ts); Convert to a
// text box, sticky note or to-do list; and Handwriting feel.

import type { Element } from '../../../model';
import type { Frozen } from '../../../store';
import type { BlockKind } from '../../../text/convert';
import type { MenuContext, MenuItem } from '../model';
import { BANDS, type MenuSection } from '../registry';
import { SHORTCUTS } from '../shortcuts';
import { choices, shared } from './common';
import { textFormatItems } from './text-format';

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

/** Handwriting: Uniform or Natural letters for the selected text boxes and notes. */
export function handwritingItem(context: MenuContext): MenuItem {
  const { editor, t } = context;
  const blocks = context.elements.filter((el) => el.type === 'text' || el.type === 'note');
  const natural = shared(blocks.map((el) => ('style' in el && el.style.natural) === true));
  return {
    id: 'handwriting',
    label: t('menu.handwriting'),
    disabled: blocks.every((el) => el.locked),
    submenu: choices<boolean>(
      'handwriting',
      [
        { value: false, label: t('menu.handwriting.uniform') },
        { value: true, label: t('menu.handwriting.natural') },
      ],
      natural,
      (value) =>
        editor.setHandwriting(
          value,
          blocks.map((el) => el.id),
        ),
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
          icon: 'edit',
          label: context.t('menu.editText'),
          shortcut: SHORTCUTS.edit,
          disabled: el.locked,
          run: () => context.editor.editText(el.id),
        },
        ...textFormatItems(context, [el]),
        convertItem(context, el, el.type),
        handwritingItem(context),
      ];
    },
  },
];
