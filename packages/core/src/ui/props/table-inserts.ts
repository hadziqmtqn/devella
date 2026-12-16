// Inserting a row above or below, or a column left or right, of a table's active cell: the four
// buttons the settings panel's Table structure and the table bubble share. They call the public
// editor API only; nothing goes above the header row.

import type { Editor } from '../../api';
import type { Translate } from '../../i18n';
import type { TableElement } from '../../model';
import type { Frozen } from '../../store';
import type { TableCell } from '../../table/active-cell';
import type { BubbleIconName } from '../bubble/icons';

export interface TableInsert {
  readonly id:
    | 'insert-row-above'
    | 'insert-row-below'
    | 'insert-column-left'
    | 'insert-column-right';
  /** The tooltip: "Insert a row above the active cell". */
  readonly tip: string;
  readonly icon: BubbleIconName;
  readonly disabled: boolean;
  run(): void;
}

/** `table`'s active cell, or null when it has none or is locked (nothing can change there). */
export function activeCellOf(editor: Editor, table: Frozen<TableElement>): TableCell | null {
  const cell = editor.getActiveTableCell();
  return cell?.id === table.id && !table.locked ? cell : null;
}

/** The four inserts around `cell` of `table`; all disabled when `cell` is null. */
export function tableInserts(
  editor: Editor,
  t: Translate,
  table: Frozen<TableElement>,
  cell: TableCell | null,
): TableInsert[] {
  const { id } = table;
  const off = cell === null;
  const row = cell?.row ?? 0;
  const col = cell?.col ?? 0;
  return [
    {
      id: 'insert-row-above',
      tip: t('panel.table.insertRowAboveTip'),
      icon: 'insert-row-above',
      disabled: off || (table.header && row === 0),
      run: () => editor.insertTableRow(id, row),
    },
    {
      id: 'insert-row-below',
      tip: t('panel.table.insertRowBelowTip'),
      icon: 'add-row',
      disabled: off,
      run: () => editor.insertTableRow(id, row + 1),
    },
    {
      id: 'insert-column-left',
      tip: t('panel.table.insertColumnLeftTip'),
      icon: 'insert-column-left',
      disabled: off,
      run: () => editor.insertTableColumn(id, col),
    },
    {
      id: 'insert-column-right',
      tip: t('panel.table.insertColumnRightTip'),
      icon: 'add-column',
      disabled: off,
      run: () => editor.insertTableColumn(id, col + 1),
    },
  ];
}
