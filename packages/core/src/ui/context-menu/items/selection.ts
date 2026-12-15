// What every selection menu has, from the spec: Duplicate; Copy to and Move to another page or
// the canvas; Arrange; Lock position; Delete, in red at the bottom. Cut, Copy, Paste, Style, Align
// and Group are in clipboard.ts; Save as sticker comes with #75; Export is in export.ts.

import { pageOrder } from '../../../pages';
import type { ArrangeOrder } from '../../../selection/arrange';
import { type MenuEntry, type MenuItem, SEPARATOR } from '../model';
import { BANDS, type MenuSection } from '../registry';
import { SHORTCUTS } from '../shortcuts';
import { targetIds } from './common';

export const selectionSections: readonly MenuSection[] = [
  {
    id: 'duplicate',
    target: 'selection',
    band: BANDS.selection.edit,
    // After cut, copy and paste (#76); Save as sticker (#75) follows it.
    order: 40,
    items: ({ editor, t, event }) => [
      {
        id: 'duplicate',
        icon: 'duplicate',
        label: t('menu.duplicate'),
        shortcut: SHORTCUTS.duplicate,
        run: () => editor.duplicateElements(targetIds(event)),
      },
    ],
  },
  {
    id: 'send',
    target: 'selection',
    band: BANDS.selection.send,
    items: ({ editor, t, event, doc, elements }) => {
      const ids = targetIds(event);
      const parents = new Set(elements.map((el) => el.parentId));
      const from = parents.size === 1 ? [...parents][0] : undefined;
      const pages = pageOrder(doc);
      const list = (prefix: string, send: (sheet: string | null) => void, skip?: string | null) => {
        const entries: MenuEntry[] = pages.map((sheet) => ({
          id: `${prefix}-${sheet.id}`,
          label: sheet.name,
          disabled: sheet.id === skip,
          run: () => send(sheet.id),
        }));
        if (entries.length > 0) entries.push(SEPARATOR);
        entries.push({
          id: `${prefix}-canvas`,
          label: t('menu.canvas'),
          disabled: skip === null,
          run: () => send(null),
        });
        return entries;
      };
      return [
        {
          id: 'copy-to',
          icon: 'copy',
          label: t('menu.copyTo'),
          submenu: list('copy-to', (sheet) => editor.copyElementsTo(sheet, ids)),
        },
        {
          id: 'move-to',
          icon: 'move',
          label: t('menu.moveTo'),
          // Locked blocks stay where they are.
          disabled: elements.every((el) => el.locked),
          submenu: list('move-to', (sheet) => editor.moveElementsTo(sheet, ids), from),
        },
      ];
    },
  },
  {
    id: 'arrange',
    target: 'selection',
    band: BANDS.selection.arrange,
    items: ({ editor, t, event }) => {
      const order = (value: ArrangeOrder, label: string): MenuItem => ({
        id: `arrange-${value}`,
        label,
        run: () => editor.arrangeElements(value, targetIds(event)),
      });
      return [
        {
          id: 'arrange',
          icon: 'front',
          label: t('menu.arrange'),
          submenu: [
            order('front', t('menu.arrange.front')),
            order('forward', t('menu.arrange.forward')),
            order('backward', t('menu.arrange.backward')),
            order('back', t('menu.arrange.back')),
          ],
        },
      ];
    },
  },
  {
    id: 'lock',
    target: 'selection',
    band: BANDS.selection.lock,
    items: ({ editor, t, event, elements }) => {
      const locked = elements.length > 0 && elements.every((el) => el.locked);
      const ids = targetIds(event);
      return [
        {
          id: 'lock',
          label: t('menu.lock'),
          check: 'checkbox',
          checked: locked,
          run: () => (locked ? editor.unlockElements(ids) : editor.lockElements(ids)),
        },
      ];
    },
  },
  {
    id: 'delete',
    target: 'selection',
    band: BANDS.selection.delete,
    items: ({ editor, t, event, elements }) => [
      {
        id: 'delete',
        icon: 'trash',
        label: t('menu.delete'),
        shortcut: SHORTCUTS.delete,
        danger: true,
        // Locked blocks are kept.
        disabled: elements.every((el) => el.locked),
        run: () => editor.deleteElements(targetIds(event)),
      },
    ],
  },
];
