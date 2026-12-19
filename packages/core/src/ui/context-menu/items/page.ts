// An empty spot on a page: Insert here; Select all on this page; Paper (template, colour and
// texture) and Page settings (the settings panel, when the UI has it);
// Duplicate page, Move page, Rename; Delete page, in red at the bottom, which says in the toast how
// to undo it. Paste here is in clipboard.ts, Export this page in export.ts.

import type { Editor } from '../../../api';
import type { PaperTemplate, Sheet } from '../../../model';
import { isCover, PAPER_COLORS, pageOrder } from '../../../pages';
import { EDIT_SHORTCUTS } from '../../../shortcuts/editing';
import type { Frozen } from '../../../store';
import { type MenuContext, type MenuEntry, SEPARATOR } from '../model';
import { BANDS, type MenuSection } from '../registry';
import { formatShortcut } from '../shortcuts';
import { choices } from './common';
import { insertHere } from './insert';
import { colorChoices, type PaperTexture, pageTemplateChoices, textureChoices } from './paper';

export const pageSections: readonly MenuSection[] = [
  {
    id: 'page-insert',
    target: 'page',
    band: BANDS.page.insert,
    items: (context) => [insertHere(context, false)],
  },
  {
    id: 'page-select',
    target: 'page',
    band: BANDS.page.select,
    items: ({ editor, t, doc, sheet }) => {
      if (!sheet) return null;
      const ids = doc.elements.filter((el) => el.parentId === sheet.id).map((el) => el.id);
      return [
        {
          id: 'select-page',
          icon: 'select',
          label: t('menu.selectPage'),
          disabled: ids.length === 0,
          run: () => editor.setSelection(ids),
        },
      ];
    },
  },
  {
    id: 'page-paper',
    target: 'page',
    band: BANDS.page.paper,
    items: (context) => {
      const { t, sheet } = context;
      if (!sheet) return null;
      const submenu = paperSubmenu(context, sheet);
      const open = context.settings;
      return [
        { id: 'paper', label: t('menu.paper'), icon: 'canvas', submenu },
        ...(open
          ? [
              {
                id: 'page-settings',
                icon: 'sidebar' as const,
                label: t('menu.pageSettings'),
                run: () => open('page', sheet.id),
              },
            ]
          : []),
      ];
    },
  },
  {
    id: 'page-manage',
    target: 'page',
    band: BANDS.page.page,
    items: ({ editor, t, doc, sheet, rename }) => {
      if (!sheet) return null;
      const order = pageOrder(doc);
      const at = order.findIndex((s) => s.id === sheet.id);
      const end = order.length - 1;
      const move = (id: string, label: string, to: number) => ({
        id,
        label,
        disabled: to === at || to < 0 || to > end,
        run: () => editor.reorderSheet(sheet.id, to),
      });
      return [
        {
          id: 'duplicate-page',
          icon: 'duplicate',
          label: t('menu.duplicatePage'),
          run: () => editor.duplicateSheet(sheet.id),
        },
        {
          id: 'move-page',
          icon: 'move',
          label: t('menu.movePage'),
          disabled: order.length < 2,
          submenu: [
            move('move-page-first', t('menu.movePage.first'), 0),
            move('move-page-earlier', t('menu.movePage.earlier'), at - 1),
            move('move-page-later', t('menu.movePage.later'), at + 1),
            move('move-page-last', t('menu.movePage.last'), end),
          ],
        },
        {
          id: 'rename-page',
          label: t('menu.renamePage'),
          icon: 'edit',
          run: () => rename(sheet.id),
        },
      ];
    },
  },
  {
    id: 'page-delete',
    target: 'page',
    band: BANDS.page.delete,
    items: ({ editor, t, sheet, notify, mac }) =>
      sheet
        ? [
            {
              id: 'delete-page',
              icon: 'trash',
              label: t('menu.deletePage'),
              danger: true,
              run: () => {
                if (!editor.removeSheet(sheet.id)) return;
                const undo = formatShortcut(EDIT_SHORTCUTS.undo, mac ?? false, t);
                notify?.(t('menu.pageDeleted', { name: sheet.name, undo }));
              },
            },
          ]
        : null,
  },
];

// Template, colour and texture, one group each. A cover keeps only the texture: its cloth hides
// the paper colour, and it is made with Add cover rather than chosen as a template. Its colour and
// pattern are in Page settings.
function paperSubmenu({ editor, t }: MenuContext, sheet: Frozen<Sheet>): MenuEntry[] {
  const paper = (change: Parameters<Editor['setSheetPaper']>[1]) =>
    editor.setSheetPaper(sheet.id, change);
  const texture = choices<PaperTexture>(
    'paper-texture',
    textureChoices(t),
    sheet.paper.texture === 'grain' ? 'grain' : 'smooth',
    (value) => paper({ texture: value === 'grain' ? 'grain' : null }),
  );
  if (isCover(sheet)) return texture;
  return [
    ...choices<PaperTemplate>(
      'paper-template',
      pageTemplateChoices(t),
      sheet.paper.template,
      (template) => paper({ template }),
    ),
    SEPARATOR,
    ...choices<string>(
      'paper-color',
      colorChoices(t, PAPER_COLORS),
      sheet.paper.color.toLowerCase(),
      (color) => paper({ color }),
    ),
    SEPARATOR,
    ...texture,
  ];
}
