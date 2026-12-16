// Table cells: Edit cell, Insert a row or column, Move its row or column, Delete row, Delete
// column, Equalize column widths, Header row and Clear cell, for the cell under the pointer.

import type { TableElement } from '../../../model';
import type { Frozen } from '../../../store';
import { canMoveTableColumn, canMoveTableRow } from '../../../table';
import { BANDS, type MenuSection } from '../registry';
import { SHORTCUTS } from '../shortcuts';
import { single } from './text';

export const tableSections: readonly MenuSection[] = [
  {
    id: 'table',
    target: 'selection',
    band: BANDS.selection.kind,
    items: (context) => {
      const { editor, t, event } = context;
      const el = single(context);
      const cell = event.target.kind === 'selection' ? event.target.cell : undefined;
      if (el?.type !== 'table' || !cell) return null;
      const table = el as Frozen<TableElement>;
      const { id } = table;
      const { row, col } = cell;
      const rows = table.cells.length;
      const cols = table.colWidths.length;
      const locked = table.locked;
      return [
        {
          id: 'edit-cell',
          icon: 'edit',
          label: t('menu.editCell'),
          shortcut: SHORTCUTS.edit,
          disabled: locked,
          run: () => editor.editTableCell(id, row, col),
        },
        {
          id: 'insert',
          icon: 'plus',
          label: t('menu.insert'),
          disabled: locked,
          submenu: [
            {
              id: 'insert-row-above',
              icon: 'insert-row-above',
              label: t('menu.insert.rowAbove'),
              // Nothing goes above the header row.
              disabled: table.header && row === 0,
              run: () => editor.insertTableRow(id, row),
            },
            {
              id: 'insert-row-below',
              icon: 'add-row',
              label: t('menu.insert.rowBelow'),
              run: () => editor.insertTableRow(id, row + 1),
            },
            {
              id: 'insert-column-left',
              icon: 'insert-column-left',
              label: t('menu.insert.columnLeft'),
              run: () => editor.insertTableColumn(id, col),
            },
            {
              id: 'insert-column-right',
              icon: 'add-column',
              label: t('menu.insert.columnRight'),
              run: () => editor.insertTableColumn(id, col + 1),
            },
          ],
        },
        {
          id: 'move',
          icon: 'move-row-down',
          label: t('menu.move'),
          disabled: locked,
          submenu: [
            {
              id: 'move-row-up',
              icon: 'move-row-up',
              label: t('menu.move.rowUp'),
              disabled: !canMoveTableRow(table, row, row - 1),
              run: () => editor.moveTableRow(id, row, row - 1),
            },
            {
              id: 'move-row-down',
              icon: 'move-row-down',
              label: t('menu.move.rowDown'),
              disabled: !canMoveTableRow(table, row, row + 1),
              run: () => editor.moveTableRow(id, row, row + 1),
            },
            {
              id: 'move-column-left',
              icon: 'move-column-left',
              label: t('menu.move.columnLeft'),
              disabled: !canMoveTableColumn(table, col, col - 1),
              run: () => editor.moveTableColumn(id, col, col - 1),
            },
            {
              id: 'move-column-right',
              icon: 'move-column-right',
              label: t('menu.move.columnRight'),
              disabled: !canMoveTableColumn(table, col, col + 1),
              run: () => editor.moveTableColumn(id, col, col + 1),
            },
          ],
        },
        {
          id: 'delete-row',
          icon: 'delete-row',
          label: t('menu.deleteRow'),
          disabled: locked || rows <= 1,
          run: () => editor.deleteTableRow(id, row),
        },
        {
          id: 'delete-column',
          icon: 'delete-column',
          label: t('menu.deleteColumn'),
          disabled: locked || cols <= 1,
          run: () => editor.deleteTableColumn(id, col),
        },
        {
          id: 'equalize-columns',
          icon: 'distribute-h',
          label: t('menu.equalizeColumns'),
          disabled: locked || cols <= 1,
          run: () => editor.equalizeTableColumns(id),
        },
        {
          id: 'header-row',
          label: t('menu.headerRow'),
          check: 'checkbox',
          checked: table.header,
          disabled: locked,
          run: () => editor.setTableHeader(id, { header: !table.header }),
        },
        {
          id: 'clear-cell',
          icon: 'eraser',
          label: t('menu.clearCell'),
          disabled: locked || (table.cells[row]?.[col] ?? '') === '',
          run: () => editor.setTableCell(id, row, col, ''),
        },
      ];
    },
  },
];
