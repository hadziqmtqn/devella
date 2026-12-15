// The export items at the end of each menu (spec, Menu konteks; Ekspor): Export › Export
// selection… and Copy as image for a selection, Export this page… on an empty spot of a page,
// Export the whole canvas… on the empty canvas. The "…" items open the export dialog on that
// scope (the `exportDialog` hook, absent without the dialog); Copy as image shows only where the
// clipboard can take a picture. The watermark is the export's own (export/), as in the dialog.

import { NAV_SHORTCUTS } from '../../../shortcuts/navigation';
import type { MenuItem } from '../model';
import { BANDS, type MenuSection } from '../registry';
import { targetIds } from './common';

export const exportSections: readonly MenuSection[] = [
  {
    id: 'selection-export',
    target: 'selection',
    band: BANDS.selection.export,
    items: ({ editor, t, event, exportDialog }) => {
      const ids = targetIds(event);
      const submenu: MenuItem[] = [];
      if (exportDialog) {
        submenu.push({
          id: 'export-selection',
          icon: 'export',
          label: t('menu.exportSelection'),
          // The shortcut opens the dialog on the selection too.
          shortcut: NAV_SHORTCUTS.export,
          run: () => exportDialog({ scope: 'selection' }),
        });
      }
      if (editor.canCopyImage()) {
        submenu.push({
          id: 'copy-image',
          icon: 'image',
          label: t('menu.copyAsImage'),
          // Called straight from the click: Safari only lets the clipboard take a picture there.
          run: () => void editor.copyImage({ scope: 'selection', ids }).catch(() => false),
        });
      }
      return submenu.length > 0
        ? [{ id: 'export', label: t('menu.export'), icon: 'export', submenu }]
        : null;
    },
  },
  {
    id: 'page-export',
    target: 'page',
    band: BANDS.page.export,
    items: ({ t, sheet, exportDialog }) =>
      sheet && exportDialog
        ? [
            {
              id: 'export-page',
              icon: 'export',
              label: t('menu.exportPage'),
              // The page under the pointer, not the one most in view.
              run: () => exportDialog({ scope: 'page', sheet: sheet.id }),
            },
          ]
        : null,
  },
  {
    id: 'canvas-export',
    target: 'canvas',
    band: BANDS.canvas.export,
    items: ({ editor, t, exportDialog }) =>
      exportDialog
        ? [
            {
              id: 'export-canvas',
              icon: 'export',
              label: t('menu.exportCanvas'),
              disabled: editor.measureExport({ scope: 'canvas' }) === null,
              run: () => exportDialog({ scope: 'canvas' }),
            },
          ]
        : null,
  },
];
