// An empty spot on a page: Insert here; Select all on this page; Paper (template and colour) and
// Page settings (the settings panel, when the UI has it);
// Duplicate page, Move page, Rename; Delete page, in red at the bottom. Paste here is in clipboard.ts,
// paper texture and the notebook templates with #79, Export this page in export.ts.

import type { CanvasTemplate } from '../../../model';
import { PAPER_COLORS, pageOrder } from '../../../pages';
import { type MenuEntry, SEPARATOR } from '../model';
import { BANDS, type MenuSection } from '../registry';
import { choices } from './common';
import { insertHere } from './insert';
import { colorChoices, templateChoices } from './paper';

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
      const { editor, t, sheet } = context;
      if (!sheet) return null;
      const template = sheet.paper.template;
      const submenu: MenuEntry[] = [
        ...choices<CanvasTemplate>(
          'paper-template',
          templateChoices(t),
          template === 'blank' || template === 'lined' || template === 'grid' || template === 'dot'
            ? template
            : undefined,
          (value) => editor.setSheetPaper(sheet.id, { template: value }),
        ),
        SEPARATOR,
        ...choices<string>(
          'paper-color',
          colorChoices(t, PAPER_COLORS),
          sheet.paper.color.toLowerCase(),
          (color) => editor.setSheetPaper(sheet.id, { color }),
        ),
      ];
      const open = context.settings;
      return [
        { id: 'paper', label: t('menu.paper'), submenu },
        ...(open
          ? [
              {
                id: 'page-settings',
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
          label: t('menu.duplicatePage'),
          run: () => editor.duplicateSheet(sheet.id),
        },
        {
          id: 'move-page',
          label: t('menu.movePage'),
          disabled: order.length < 2,
          submenu: [
            move('move-page-first', t('menu.movePage.first'), 0),
            move('move-page-earlier', t('menu.movePage.earlier'), at - 1),
            move('move-page-later', t('menu.movePage.later'), at + 1),
            move('move-page-last', t('menu.movePage.last'), end),
          ],
        },
        { id: 'rename-page', label: t('menu.renamePage'), run: () => rename(sheet.id) },
      ];
    },
  },
  {
    id: 'page-delete',
    target: 'page',
    band: BANDS.page.delete,
    items: ({ editor, t, sheet }) =>
      sheet
        ? [
            {
              id: 'delete-page',
              label: t('menu.deletePage'),
              danger: true,
              run: () => editor.removeSheet(sheet.id),
            },
          ]
        : null,
  },
];
