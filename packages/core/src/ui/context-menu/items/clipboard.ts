// Clipboard items, from the spec's "Menu konteks": Cut, Copy and Paste above Duplicate for blocks;
// Style (copy and paste style); Align and Distribute with more than one block; Group or Ungroup;
// and Paste here, first on an empty page or the empty canvas. Locked blocks keep Copy; Cut, Align,
// Distribute and Group are disabled when every block is locked, as Delete and Move to are.

import type { AlignEdge, DistributeAxis } from '../../../arrange/align';
import { unitsOf } from '../../../arrange/units';
import { canGroup, canUngroup } from '../../../groups/commands';
import type { MenuContext, MenuItem } from '../model';
import { BANDS, type MenuSection } from '../registry';
import { SHORTCUTS } from '../shortcuts';
import { targetIds } from './common';

const pasteHere = ({ editor, t, event }: MenuContext): MenuItem => ({
  id: 'paste-here',
  icon: 'paste',
  label: t('menu.pasteHere'),
  disabled: !editor.canPaste(),
  run: () => void editor.pasteElements({ at: event.world }),
});

const edges = (t: MenuContext['t']): [AlignEdge, string][] => [
  ['left', t('menu.align.left')],
  ['center', t('menu.align.center')],
  ['right', t('menu.align.right')],
  ['top', t('menu.align.top')],
  ['middle', t('menu.align.middle')],
  ['bottom', t('menu.align.bottom')],
];

const axes = (t: MenuContext['t']): [DistributeAxis, string][] => [
  ['horizontal', t('menu.distribute.horizontal')],
  ['vertical', t('menu.distribute.vertical')],
];

export const clipboardSections: readonly MenuSection[] = [
  {
    id: 'clipboard',
    target: 'selection',
    band: BANDS.selection.edit,
    // Before Duplicate (order 40).
    order: 10,
    items: ({ editor, t, event, elements }) => {
      const ids = targetIds(event);
      return [
        {
          id: 'cut',
          icon: 'cut',
          label: t('menu.cut'),
          shortcut: SHORTCUTS.cut,
          // Locked blocks are copied but kept.
          disabled: elements.every((el) => el.locked),
          run: () => editor.cutElements(ids),
        },
        {
          id: 'copy',
          icon: 'copy',
          label: t('menu.copy'),
          shortcut: SHORTCUTS.copy,
          run: () => editor.copyElements(ids),
        },
        {
          id: 'paste',
          icon: 'paste',
          label: t('menu.paste'),
          shortcut: SHORTCUTS.paste,
          disabled: !editor.canPaste(),
          run: () => void editor.pasteElements(),
        },
      ];
    },
  },
  {
    id: 'style',
    target: 'selection',
    band: BANDS.selection.style,
    items: ({ editor, t, event, element, elements }) => {
      const ids = targetIds(event);
      const source = element ?? elements[0];
      return [
        {
          id: 'style',
          label: t('menu.style'),
          submenu: [
            {
              id: 'copy-style',
              icon: 'copy',
              label: t('menu.style.copy'),
              shortcut: SHORTCUTS.copyStyle,
              disabled: elements.length !== 1 || source?.type === 'sticker',
              run: () => editor.copyStyle(source?.id),
            },
            {
              id: 'paste-style',
              icon: 'paste',
              label: t('menu.style.paste'),
              shortcut: SHORTCUTS.pasteStyle,
              disabled: !editor.canPasteStyle(),
              run: () => editor.pasteStyle(ids),
            },
          ],
        },
      ];
    },
  },
  {
    id: 'align',
    target: 'selection',
    band: BANDS.selection.align,
    items: ({ editor, t, event, doc }) => {
      const ids = targetIds(event);
      const units = unitsOf(doc, ids);
      const count = units.length;
      if (count < 2) return null;
      // Locked blocks stay put; with nothing else to move there is nothing to align.
      const stuck = units.every((unit) => unit.fixed);
      return [
        {
          id: 'align',
          icon: 'align-left',
          label: t('menu.align'),
          disabled: stuck,
          submenu: edges(t).map(([edge, label]) => ({
            id: `align-${edge}`,
            label,
            run: () => editor.alignElements(edge, ids),
          })),
        },
        {
          id: 'distribute',
          icon: 'distribute-h',
          label: t('menu.distribute'),
          disabled: count < 3 || stuck,
          submenu: axes(t).map(([axis, label]) => ({
            id: `distribute-${axis}`,
            label,
            run: () => editor.distributeElements(axis, ids),
          })),
        },
      ];
    },
  },
  {
    id: 'group',
    target: 'selection',
    band: BANDS.selection.group,
    items: ({ editor, t, event, doc, elements }) => {
      const ids = targetIds(event);
      const items: MenuItem[] = [];
      if (canGroup(doc, ids)) {
        items.push({
          id: 'group',
          icon: 'group',
          label: t('menu.group'),
          shortcut: SHORTCUTS.group,
          disabled: elements.every((el) => el.locked),
          run: () => editor.groupElements(ids),
        });
      }
      if (canUngroup(doc, ids)) {
        items.push({
          id: 'ungroup',
          icon: 'ungroup',
          label: t('menu.ungroup'),
          shortcut: SHORTCUTS.ungroup,
          run: () => editor.ungroupElements(ids),
        });
      }
      return items;
    },
  },
  {
    id: 'page-paste',
    target: 'page',
    band: BANDS.page.insert,
    order: -10,
    items: (context) => [pasteHere(context)],
  },
  {
    id: 'canvas-paste',
    target: 'canvas',
    band: BANDS.canvas.insert,
    order: -10,
    items: (context) => [pasteHere(context)],
  },
];
