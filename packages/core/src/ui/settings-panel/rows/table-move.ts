// The Table structure row's third line: move the active cell's row up or down and its column
// left or right. Off with no active cell, at the table's edges, above the header row and on a
// locked table.

import type { TableElement } from '../../../model';
import type { Frozen } from '../../../store';
import { canMoveTableColumn, canMoveTableRow } from '../../../table';
import type { PropScope } from '../../props/scope';
import type { PanelRow } from '../model';
import { button } from './common';

export function tableMoveRow(scope: PropScope, table: Frozen<TableElement>): PanelRow {
  const { editor, t } = scope;
  const active = editor.getActiveTableCell();
  const cell = active?.id === table.id && !table.locked ? active : null;
  const row = (id: 'move-row-up' | 'move-row-down', label: string, by: number) =>
    button(
      id,
      label,
      { icon: id },
      () => cell && editor.moveTableRow(table.id, cell.row, cell.row + by),
      { disabled: !cell || !canMoveTableRow(table, cell.row, cell.row + by) },
    );
  const column = (id: 'move-column-left' | 'move-column-right', label: string, by: number) =>
    button(
      id,
      label,
      { icon: id },
      () => cell && editor.moveTableColumn(table.id, cell.col, cell.col + by),
      { disabled: !cell || !canMoveTableColumn(table, cell.col, cell.col + by) },
    );
  return {
    id: 'table-move',
    continues: true,
    segmented: true,
    entries: [
      row('move-row-up', t('panel.table.moveRowUpTip'), -1),
      row('move-row-down', t('panel.table.moveRowDownTip'), 1),
      column('move-column-left', t('panel.table.moveColumnLeftTip'), -1),
      column('move-column-right', t('panel.table.moveColumnRightTip'), 1),
    ],
  };
}
